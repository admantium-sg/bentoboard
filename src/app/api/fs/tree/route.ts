import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { buildTree, type TreeEntryInput } from '@/lib/file-tree'
import { lastCommitDates, listTreeRecursiveWithDirs, type GitRepo } from '@/lib/git/repo'
import { resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * The modification time of a file in the working copy.
 *
 * The fallback for a file that was never committed: a git tree holds no
 * time of its own, so the file system is the only source left.
 */
function fileModifiedAt(workspaceRoot: string, gitPath: string): string | undefined {
  try {
    return fs.statSync(path.join(workspaceRoot, gitPath)).mtime.toISOString()
  } catch {
    return undefined
  }
}

/**
 * List the file tree of the repository.
 * GET /api/fs/tree?path=/relative/path
 *
 * The tree starts at the repository root and holds every folder of the
 * repository. No folder is treated specially.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const relativePath = searchParams.get('path') || ''
    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo = { dir: workspaceRoot, env: process.env }

    const gitPath = path.relative(workspaceRoot, resolveInside(workspaceRoot, relativePath))
      .split(path.sep)
      .join('/')
    const prefix = gitPath === '' ? '' : `${gitPath}/`

    const entries = await listTreeRecursiveWithDirs(repo, 'HEAD', gitPath)
    const dates = await lastCommitDates(repo, gitPath).catch(() => new Map<string, string>())
    const items: TreeEntryInput[] = []
    for (const entry of entries) {
      if (entry.mode === '120000') continue
      const entryPath = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path
      if (entry.type === 'tree') {
        // The folder that was asked for is the root of the tree, not a child.
        if (entryPath === gitPath) continue
        items.push({ path: entryPath, type: 'directory' })
        continue
      }
      if (entry.type !== 'blob') continue
      const modifiedAt = dates.get(entry.path) ?? fileModifiedAt(workspaceRoot, entry.path)
      items.push({
        path: entryPath,
        type: 'file',
        size: entry.size,
        ...(modifiedAt === undefined ? {} : { modifiedAt }),
      })
    }

    return NextResponse.json({
      path: gitPath,
      tree: buildTree(items),
      count: items.length,
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/fs/tree:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
