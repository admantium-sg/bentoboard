import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { buildTree, type TreeEntryInput } from '@/lib/file-tree'
import { isDoneContent } from '@/lib/done-marker'
import { baseGitEnv, lastCommitDates, listTreeRecursiveWithDirs, type GitRepo } from '@/lib/git/repo'
import { resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceForRequest } from '@/lib/workspace-request'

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
 * Is the file done?
 *
 * The marker lives in the frontmatter of the file. Only a markdown file can carry
 * one, so the other files are never read.
 */
function fileIsDone(workspaceRoot: string, gitPath: string): boolean {
  if (!gitPath.toLowerCase().endsWith('.md')) return false
  try {
    return isDoneContent(fs.readFileSync(path.join(workspaceRoot, gitPath), 'utf-8'))
  } catch {
    return false
  }
}

/**
 * List the file tree of the repository — the data of the File List.
 * GET /api/fs/file-list?path=/relative/path
 *
 * The File List, the Inbox, the Skills and the Research view read their
 * folders from this tree.
 *
 * The tree starts at the repository root and holds every folder of the
 * repository. No folder is treated specially.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const relativePath = searchParams.get('path') || ''
    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo = { dir: workspaceRoot, env: baseGitEnv() }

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
        // The folders above it are not part of the answer either.
        if (entry.path === gitPath || gitPath.startsWith(`${entry.path}/`)) continue
        items.push({ path: entryPath, type: 'directory' })
        continue
      }
      if (entry.type !== 'blob') continue
      const modifiedAt = dates.get(entry.path) ?? fileModifiedAt(workspaceRoot, entry.path)
      const done = fileIsDone(workspaceRoot, entry.path)
      items.push({
        path: entryPath,
        type: 'file',
        size: entry.size,
        ...(modifiedAt === undefined ? {} : { modifiedAt }),
        ...(done ? { done } : {}),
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
      return httpErrorResponse(error)
    }
    console.error('Error in /api/fs/file-list:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
