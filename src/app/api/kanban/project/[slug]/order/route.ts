import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { runGit } from '@/lib/git/repo'
import { listProjects } from '@/lib/git/project-source'
import { PROJECT_FILE, projectFileContent, type ProjectMeta } from '@/lib/project-meta'
import {
  ORDER_GAP_THRESHOLD,
  neighbourGap,
  normalizeProjectOrder,
  orderForIndex,
  setOrderInFrontmatter,
  sortProjectsByOrder,
} from '@/lib/project-order'
import { isSafeSegment, gitPathFor, safeChild, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { readJsonObject } from '@/lib/security'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

interface Write {
  filePath: string
  gitPath: string
  content: string
}

/**
 * Write the order of a project into its `project.md`.
 * POST /api/kanban/project/[slug]/order
 * Body: { index }
 *
 * The index is the place the project takes in the list of the overview,
 * counted from the top (the reading order of the grid). The route reads the
 * projects from the repository, writes the order between the two neighbours
 * of the project and commits the file of the project — one file, one commit.
 * When the gap between the neighbours gets too small, the orders of the list
 * are rewritten as clean numbers, again in one commit.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params
    if (!isSafeSegment(slug)) {
      return NextResponse.json({ error: 'Invalid project' }, { status: 400 })
    }

    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { index } = body
    if (typeof index !== 'number' || !Number.isFinite(index) || index < 0) {
      return NextResponse.json({ error: 'A valid index is required' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo = workspace.repo

    return await runSerialized(workspaceRoot, async () => {
      const sources = await listProjects(repo, workspaceRoot)
      const list = sortProjectsByOrder(
        sources.map((source) => ({ slug: source.slug, order: source.meta.order }))
      )
      const moved = list.find((project) => project.slug === slug)
      if (!moved) {
        return NextResponse.json({ error: 'Project not found', slug }, { status: 404 })
      }

      // The place the project takes in the list, counted from the top.
      const targetIndex = Math.max(0, Math.min(Math.floor(index), list.length - 1))
      const order = orderForIndex(list, moved, targetIndex)
      const gap = neighbourGap(list, moved, targetIndex, order)

      // The files that change: the moved project — or the whole list, when the
      // orders have to be normalized.
      const writes: Write[] = []
      let normalized = false
      if (gap < ORDER_GAP_THRESHOLD) {
        normalized = true
        const rest = list.filter((project) => project.slug !== slug)
        const placed = [...rest.slice(0, targetIndex), moved, ...rest.slice(targetIndex)]
        for (const entry of normalizeProjectOrder(placed)) {
          const source = sources.find((candidate) => candidate.slug === entry.project.slug)
          writes.push(writeFor(workspaceRoot, entry.project.slug, source?.meta ?? null, source?.content ?? null, entry.order))
        }
      } else {
        const source = sources.find((candidate) => candidate.slug === slug)
        writes.push(writeFor(workspaceRoot, slug, source?.meta ?? null, source?.content ?? null, order))
      }

      const backups = writes.map((write) => ({
        filePath: write.filePath,
        content: fs.existsSync(write.filePath) ? fs.readFileSync(write.filePath, 'utf-8') : null,
      }))

      try {
        for (const write of writes) {
          const dir = path.dirname(write.filePath)
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
          const tempPath = uuidTempPath(dir, path.basename(write.filePath))
          try {
            fs.writeFileSync(tempPath, write.content, 'utf-8')
            fs.renameSync(tempPath, write.filePath)
          } catch (error) {
            fs.rmSync(tempPath, { force: true })
            throw error
          }
        }

        const gitPaths = writes.map((write) => write.gitPath)
        const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', ...gitPaths])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) {
          await commitAndPublish(workspace, changed, `feat(kanban): reorder projects ${slug}`)
        }

        return NextResponse.json({
          success: true,
          slug,
          order,
          normalized,
          changed: changed.length,
        })
      } catch (error) {
        // The working copy goes back to the state before the write.
        await runGit(repo, ['reset', 'HEAD', '--', ...writes.map((write) => write.gitPath)]).catch(() => '')
        for (const backup of backups) {
          if (backup.content === null) {
            fs.rmSync(backup.filePath, { force: true })
          } else {
            fs.writeFileSync(backup.filePath, backup.content, 'utf-8')
          }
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
    console.error('Error in /api/kanban/project/[slug]/order:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * The write of the `project.md` of a project.
 * The file keeps its other keys and its body — only the order is written.
 */
function writeFor(
  workspaceRoot: string,
  slug: string,
  meta: ProjectMeta | null,
  content: string | null,
  order: number
): Write {
  const dir = safeChild(path.join(workspaceRoot, BOARD_ROOT), slug)
  const filePath = path.join(dir, PROJECT_FILE)
  const base = content ?? projectFileContent({ ...(meta ?? { name: slug, type: null, repo: null, order: null }), order: null })
  return {
    filePath,
    gitPath: gitPathFor(workspaceRoot, filePath),
    content: setOrderInFrontmatter(base, order),
  }
}
