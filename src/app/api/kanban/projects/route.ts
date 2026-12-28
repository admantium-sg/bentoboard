import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { PHASES } from '@/lib/phases'
import { isSafeSegment, gitPathFor, safeChild, unsafePathStatus } from '@/lib/path-guard'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { baseGitEnv, headHasPath, runGit, type GitRepo } from '@/lib/git/repo'
import { phaseTicketCounts } from '@/lib/git/ticket-source'
import { listProjects } from '@/lib/git/project-source'
import { projectFileContent } from '@/lib/project-meta'
import { nextProjectOrder, sortProjectsByOrder } from '@/lib/project-order'
import { readJsonObject } from '@/lib/security'
import { HttpError, httpErrorResponse, workspaceForRequest, workspaceGitForRequest } from '@/lib/workspace-request'

interface ProjectInfo {
  slug: string
  name: string
  acronym: string
  color: string
  type: string | null
  repo: string | null
  order?: number | null
  ticketCounts: Record<string, number>
  totalTickets: number
}

const TYPE_PATTERN = /^[a-z]{1,16}$/

const REPO_PATTERN = /^[a-z0-9.-]+\.[a-z]{2,}(\/[A-Za-z0-9._-]+)*$/

export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const boardRoot = `${workspaceRoot}/${BOARD_ROOT}`
    const repo: GitRepo = { dir: workspaceRoot, env: baseGitEnv() }

    const sources = await listProjects(repo, workspaceRoot)

    const projects: ProjectInfo[] = await Promise.all(
      sources.map(async (source) => {
        const { slug } = source
        const ticketCounts: Record<string, number> = {}
        let totalTickets = 0

        const counts = await phaseTicketCounts(workspaceRoot, `${BOARD_ROOT}/${slug}`)
        PHASES.forEach((phase) => {
          ticketCounts[phase] = counts[phase] ?? 0
          totalTickets += ticketCounts[phase]
        })

        const name = displayName(slug)

        const acronym = acronymOf(slug)

        const color = stringToColor(slug)

        return {
          slug,
          name,
          acronym,
          color,
          type: source.meta.type,
          repo: source.meta.repo,
          order: source.meta.order,
          ticketCounts,
          totalTickets,
        }
      })
    )

    const ordered = sortProjectsByOrder(projects)

    return NextResponse.json({
      projects: ordered,
      workspace: boardRoot,
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    console.error('Error in /api/kanban/projects:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { slug } = body
    if (typeof slug !== 'string' || !slug.trim() || !isSafeSegment(slug.trim())) {
      return NextResponse.json({ error: 'A valid project name is required' }, { status: 400 })
    }
    const name = slug.trim()

    const rawType = body.type
    const type = typeof rawType === 'string' && rawType.trim() !== '' ? rawType.trim().toLowerCase() : null
    if (type !== null && !TYPE_PATTERN.test(type)) {
      return NextResponse.json({ error: 'The type must be a short label of letters' }, { status: 400 })
    }
    const rawRepo = body.repo
    const repoUrl = typeof rawRepo === 'string' && rawRepo.trim() !== '' ? rawRepo.trim().replace(/^https?:\/\//, '') : null
    if (repoUrl !== null && !REPO_PATTERN.test(repoUrl)) {
      return NextResponse.json({ error: 'The repository must be a URL without the protocol' }, { status: 400 })
    }
    if (repoUrl !== null && type !== 'dev') {
      return NextResponse.json({ error: 'Only a dev project has a repository' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo = workspace.repo
    const base = safeChild(path.join(workspaceRoot, BOARD_ROOT), name)
    const gitPath = gitPathFor(workspaceRoot, base)

    return await runSerialized(workspaceRoot, async () => {
      if (fs.existsSync(base) || (await headHasPath(repo, gitPath))) {
        return NextResponse.json({ error: 'The project already exists', slug: name }, { status: 409 })
      }

      const created: string[] = []
      try {
        for (const phase of PHASES) {
          const dir = path.join(base, phase)
          fs.mkdirSync(dir, { recursive: true })
          fs.writeFileSync(path.join(dir, '.gitkeep'), '')
          created.push(`${BOARD_ROOT}/${name}/${phase}/.gitkeep`)
        }

        const existing = await listProjects(repo, workspaceRoot)
        const order = nextProjectOrder(existing.map((project) => ({ slug: project.slug, order: project.meta.order })))
        fs.writeFileSync(
          path.join(base, 'project.md'),
          projectFileContent({ name, type, repo: repoUrl, order }),
          'utf-8'
        )

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) {
          await commitAndPublish(workspace, changed, `feat(kanban): create project ${name}`)
        }

        return NextResponse.json({
          success: true,
          project: { slug: name, name: displayName(name), acronym: acronymOf(name), color: stringToColor(name), type, repo: repoUrl, order },
        })
      } catch (error) {
        await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
        fs.rmSync(base, { recursive: true, force: true })
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in POST /api/kanban/projects:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

function displayName(slug: string): string {
  return slug
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function acronymOf(slug: string): string {
  const acronymMatch = slug.match(/^([A-Z]{2,})/)
  return acronymMatch ? acronymMatch[1] : slug.slice(0, 4).toUpperCase()
}

function stringToColor(str: string): string {
  const colors = [
    '#3B82F6', 
    '#8B5CF6', 
    '#EC4899', 
    '#F59E0B', 
    '#10B981', 
    '#06B6D4', 
    '#EF4444', 
    '#6366F1', 
  ]

  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }

  return colors[Math.abs(hash) % colors.length]
}
