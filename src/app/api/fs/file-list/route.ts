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

function fileIsDone(content: string | undefined): boolean {
  if (content === undefined) return false
  return isDoneContent(content)
}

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
        if (entry.path === gitPath || gitPath.startsWith(`${entry.path}/`)) continue
        items.push({ path: entryPath, type: 'directory' })
        continue
      }
      if (entry.type !== 'blob') continue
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
