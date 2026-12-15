import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import path from 'path'

import { buildTree, type TreeEntryInput } from '@/lib/file-tree'
import { isDoneContent } from '@/lib/done-marker'
import {
  baseGitEnv,
  lastCommitDates,
  listTreeRecursiveWithDirs,
  readBlobs,
  type GitRepo,
} from '@/lib/git/repo'
import { resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceForRequest } from '@/lib/workspace-request'

/**
 * Is the file done?
 *
 * The marker lives in the frontmatter of the file. Only a markdown file can carry
 * one, so the other files are never read.
 */
function fileIsDone(content: string | undefined): boolean {
  if (content === undefined) return false
  return isDoneContent(content)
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

    // The done marker is read out of HEAD, like the tree and the dates: the
    // working copy is the staging area, the repository is the truth. The
    // content of every markdown file is read in one go.
    const markdownOids = entries
      .filter(
        (entry) =>
          entry.type === 'blob' &&
          entry.mode !== '120000' &&
          entry.path.toLowerCase().endsWith('.md')
      )
      .map((entry) => entry.oid)
    const contents = await readBlobs(repo, markdownOids)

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
      // The date of the file comes out of the history of the repository —
      // the same source for every file. The time of the working copy is not
      // a fallback: a fresh clone gives every file the same time.
      const modifiedAt = dates.get(entry.path)
      const done = fileIsDone(contents.get(entry.oid)?.toString('utf-8'))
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
