import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { PHASES } from '@/lib/phases'
import { isSafeSegment, gitPathFor, safeChild, unsafePathStatus } from '@/lib/path-guard'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headHasPath, runGit } from '@/lib/git/repo'
import { phaseTicketCounts, subdirectoryNames } from '@/lib/git/ticket-source'
import { readJsonObject } from '@/lib/security'
import { HttpError, workspaceForRequest, workspaceGitForRequest } from '@/lib/workspace-request'

interface ProjectInfo {
  slug: string
  name: string
  acronym: string
  color: string
  ticketCounts: Record<string, number>
  totalTickets: number
}

/**
 * List all kanban projects
 * GET /api/kanban/projects
 */
export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const boardRoot = `${workspaceRoot}/${BOARD_ROOT}`

    const projectDirs = (await subdirectoryNames(workspaceRoot, BOARD_ROOT)).filter(
      (name) => isSafeSegment(name) && name !== 'sessions'
    )

    const projects: ProjectInfo[] = await Promise.all(
      projectDirs.map(async (slug) => {
        const ticketCounts: Record<string, number> = {}
        let totalTickets = 0

        const counts = await phaseTicketCounts(workspaceRoot, `${BOARD_ROOT}/${slug}`)
        PHASES.forEach((phase) => {
          ticketCounts[phase] = counts[phase] ?? 0
          totalTickets += ticketCounts[phase]
        })

        // Generate project name from slug
        const name = displayName(slug)

        // Extract acronym from slug (first letters or specific pattern)
        const acronym = acronymOf(slug)

        // Generate color from project name
        const color = stringToColor(slug)

        return {
          slug,
          name,
          acronym,
          color,
          ticketCounts,
          totalTickets,
        }
      })
    )

    return NextResponse.json({
      projects,
      workspace: boardRoot,
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    console.error('Error in /api/kanban/projects:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * Create a project with one folder per phase.
 * POST /api/kanban/projects
 * Body: { slug }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { slug } = body
    if (typeof slug !== 'string' || !slug.trim() || !isSafeSegment(slug.trim())) {
      return NextResponse.json({ error: 'A valid project name is required' }, { status: 400 })
    }
    const name = slug.trim()

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo = workspace.repo
    const base = safeChild(path.join(workspaceRoot, BOARD_ROOT), name)
    const gitPath = gitPathFor(workspaceRoot, base)

    return await runSerialized(workspaceRoot, async () => {
      if (fs.existsSync(base) || (await headHasPath(repo, gitPath))) {
        return NextResponse.json({ error: 'The project already exists', slug: name }, { status: 409 })
      }

      // Every phase folder gets a `.gitkeep`, an empty folder is not tracked by git.
      const created: string[] = []
      try {
        for (const phase of PHASES) {
          const dir = path.join(base, phase)
          fs.mkdirSync(dir, { recursive: true })
          fs.writeFileSync(path.join(dir, '.gitkeep'), '')
          created.push(`${BOARD_ROOT}/${name}/${phase}/.gitkeep`)
        }

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) {
          await commitAndPublish(workspace, changed, `feat(kanban): create project ${name}`)
        }

        return NextResponse.json({
          success: true,
          project: { slug: name, name: displayName(name), acronym: acronymOf(name), color: stringToColor(name) },
        })
      } catch (error) {
        // A half-built project is removed again; the repository keeps what was committed.
        await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
        fs.rmSync(base, { recursive: true, force: true })
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in POST /api/kanban/projects:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** The name of a project, derived from its slug. */
function displayName(slug: string): string {
  return slug
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** The acronym of a project, derived from its slug. */
function acronymOf(slug: string): string {
  const acronymMatch = slug.match(/^([A-Z]{2,})/)
  return acronymMatch ? acronymMatch[1] : slug.slice(0, 4).toUpperCase()
}

/**
 * Generate a consistent color from a string
 */
function stringToColor(str: string): string {
  const colors = [
    '#3B82F6', // Blue
    '#8B5CF6', // Purple
    '#EC4899', // Pink
    '#F59E0B', // Amber
    '#10B981', // Emerald
    '#06B6D4', // Cyan
    '#EF4444', // Red
    '#6366F1', // Indigo
  ]

  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }

  return colors[Math.abs(hash) % colors.length]
}
