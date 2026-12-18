import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headHasPath, listTree, runGit, type GitRepo, type TreeEntry } from '@/lib/git/repo'
import { PHASES, isPhase } from '@/lib/phases'
import { ticketDirectoryExists, ticketFiles, laneTickets } from '@/lib/git/ticket-source'
import { readJsonObject, sha256 } from '@/lib/security'
import { UnsafePathError, gitPathFor, isSafeSegment, safeChild, unsafePathStatus } from '@/lib/path-guard'
import { parseTicketMarkdown, ticketIdFromFilename } from '@/lib/parsers/ticketParser'
import { nextLaneRank, sortTicketsByLane } from '@/lib/kanban-order'
import { HttpError, httpErrorResponse, workspaceForRequest, workspaceGitForRequest } from '@/lib/workspace-request'
import type { KanbanPhase, KanbanTicket } from '@/lib/types'

const TICKET_TEMPLATE = `---
order: {ORDER}
priority: normal
type: feature
---

# {TITLE}

## Description

## Tasks
- [ ]

## Acceptance Criteria
- [ ]

## Metadata
`

type TicketWithHash = KanbanTicket & { hash: string }

function repoFullName(workspaceRoot: string, project: string): string {
  return safeChild(path.join(workspaceRoot, BOARD_ROOT), project)
}

function phasePath(base: string, phase: string): string {
  if (!isPhase(phase)) throw new UnsafePathError('escape')
  return safeChild(base, phase)
}

/**
 * List tickets by project and optional phase.
 * GET /api/kanban/tickets?project=...&phase=...
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const project = searchParams.get('project')
    const phase = searchParams.get('phase')

    if (!isSafeSegment(project) || (phase !== null && !isPhase(phase))) {
      return NextResponse.json({ error: 'Invalid project or phase' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    if (!(await ticketDirectoryExists(workspaceRoot, `${BOARD_ROOT}/${project}`))) {
      return NextResponse.json({ project, phase, tickets: [], message: 'Project not found' })
    }

    const phases: readonly KanbanPhase[] = phase ? [phase] : PHASES
    const files = await ticketFiles(workspaceRoot, `${BOARD_ROOT}/${project}`)
    const tickets: TicketWithHash[] = files.flatMap((file) => {
      const filePhase = file.relativePath.split('/')[0]
      if (!isPhase(filePhase) || !phases.includes(filePhase)) return []
      try {
        const parsed = parseTicketMarkdown(file.content, `${BOARD_ROOT}/${project}/${file.relativePath}`, {
          phase: filePhase,
          project,
          modifiedAt: file.modifiedAt,
        })
        return parsed.ticket ? [{ ...parsed.ticket, hash: sha256(file.content) }] : []
      } catch {
        console.error('Failed to parse ticket:', file.relativePath)
        return []
      }
    })
    // The lane order: the cards of a lane are sorted by their rank, the two
    // terminal lanes by the date the card entered them.
    const ordered = sortTicketsByLane(tickets)

    return NextResponse.json({ project, phase, tickets: ordered })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in /api/kanban/tickets:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * Create a ticket.
 * POST /api/kanban/tickets
 * Body: { project, title, phase }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { project, title, phase = 'backlog' } = body
    if (!isSafeSegment(project) || typeof title !== 'string' || !title || !isPhase(phase)) {
      return NextResponse.json({ error: 'Valid project, title and phase are required' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const base = repoFullName(workspaceRoot, project)

    return await runSerialized(workspaceRoot, async () => {
      // The number is picked inside the queue, so two parallel creates cannot pick the
      // same number. The numbers come from the repository.
      let acronym: string | null = null
      let maxNumber = 0
      const laneEntries: TreeEntry[] = []
      for (const p of PHASES) {
        const entries = await listTree(repo, `HEAD:${BOARD_ROOT}/${project}/${p}`, '').catch(() => [])
        for (const entry of entries) {
          if (entry.type !== 'blob') continue
          const match = entry.path.replace(/\.md$/, '').match(/^([A-Z]+)-(\d+)(?:-|$)/)
          if (!match) continue
          acronym ??= match[1]
          maxNumber = Math.max(maxNumber, Number.parseInt(match[2], 10))
          if (p === phase) laneEntries.push(entry)
        }
      }

      acronym ??= project.split('-').map((part) => part.charAt(0).toUpperCase()).join('').slice(0, 3) || 'TKT'
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      const paddedNumber = String(maxNumber + 1).padStart(3, '0')
      const filename = `${acronym}-${paddedNumber}-${slug}.md`
      const target = path.join(phasePath(base, phase), filename)
      const gitPath = gitPathFor(workspaceRoot, target)
      const id = ticketIdFromFilename(filename) ?? 'UNKNOWN'
      // The new card lands on top of its lane: it gets the largest key of the
      // lane plus one, in the write that creates the file.
      const lane = await laneTickets(repo, project, phase, laneEntries)
      const order = nextLaneRank(lane, maxNumber + 1)
      const content = TICKET_TEMPLATE.replace('{TITLE}', title).replace('{ORDER}', String(order))

      let owned = false
      try {
        if (fs.existsSync(target) || (await headHasPath(repo, gitPath))) {
          return NextResponse.json({ error: 'Ticket already exists', path: `${BOARD_ROOT}/${project}/${phase}/${filename}` }, { status: 409 })
        }

        if (!fs.existsSync(base)) fs.mkdirSync(base, { recursive: true })
        PHASES.forEach((p) => {
          const dir = phasePath(base, p)
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
        })
        fs.writeFileSync(target, content, { encoding: 'utf8', flag: 'wx' })
        owned = true

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) {
          await commitAndPublish(workspace, changed, `feat(kanban): create ${project}/${id}`)
        }

        return NextResponse.json({
          success: true,
          ticket: {
            id,
            project,
            path: `${BOARD_ROOT}/${project}/${phase}/${filename}`,
            filename,
            title,
            phase,
          },
        })
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          return NextResponse.json({ error: 'Ticket already exists', path: `${BOARD_ROOT}/${project}/${phase}/${filename}` }, { status: 409 })
        }
        if (owned) {
          await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
          fs.rmSync(target, { force: true })
        }
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in POST /api/kanban/tickets:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
