import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import path from 'path'

import { baseGitEnv, lastCommitDates, listTree, runGit, type GitRepo, type TreeEntry } from '@/lib/git/repo'
import { resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceForRequest } from '@/lib/workspace-request'

interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  modifiedAt: string
}

function hiddenEntry(name: string): boolean {
  return name === 'node_modules' || name === '.git' || name.startsWith('.')
}

function toNode(entry: TreeEntry, entryPath: string, modifiedAt: string): FileNode {
  const directory = entry.type === 'tree'
  return {
    name: path.basename(entryPath),
    path: entryPath,
    type: directory ? 'directory' : 'file',
    ...(directory ? {} : { size: entry.size }),
    modifiedAt,
  }
}

function sortNodes(nodes: FileNode[]): FileNode[] {
  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

async function listGitEntries(
  repo: GitRepo,
  treeish: string,
  prefix: string,
  dates: Map<string, string>,
  fallback: string
): Promise<FileNode[]> {
  const nodes: FileNode[] = []
  for (const entry of await listTree(repo, treeish, '')) {
    if (hiddenEntry(entry.path) || entry.mode === '120000') continue
    const entryPath = prefix === '' ? entry.path : `${prefix}/${entry.path}`
    // The date of the entry is the date of its last change — the same source
    // as the file list uses, so the two views tell the same story.
    nodes.push(toNode(entry, entryPath, dates.get(entryPath) ?? fallback))
  }
  return sortNodes(nodes)
}

async function listGitPath(
  repo: GitRepo,
  relativePath: string
): Promise<{ file?: FileNode; entries?: FileNode[] } | null> {
  const modifiedAt = (await runGit(repo, ['log', '-1', '--format=%cI'])).trim()
  const dates = await lastCommitDates(repo, '')

  if (relativePath === '') {
    return { entries: await listGitEntries(repo, 'HEAD', '', dates, modifiedAt) }
  }

  const matches = await listTree(repo, 'HEAD', relativePath)
  const target = matches[0]
  if (target === undefined) return null

  if (target.type === 'blob') {
    return { file: toNode(target, relativePath, dates.get(relativePath) ?? modifiedAt) }
  }
  if (target.type !== 'tree') return null

  return { entries: await listGitEntries(repo, target.oid, target.path, dates, modifiedAt) }
}

/**
 * List one folder of the repository — the data of the File Explorer.
 * GET /api/fs/file-explorer?path=/relative/path
 *
 * The File Explorer shows one level at a time; the File List has its own
 * route with the whole tree.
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
    const result = await listGitPath(repo, gitPath)
    if (result === null) {
      return NextResponse.json({ error: 'Path not found', path: relativePath }, { status: 404 })
    }
    if (result.file !== undefined) return NextResponse.json(result.file)
    return NextResponse.json({
      path: gitPath,
      entries: result.entries ?? [],
      count: result.entries?.length ?? 0,
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in /api/fs/file-explorer:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
