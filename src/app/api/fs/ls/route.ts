import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { loadConfig } from '@/lib/git/config'
import { listTree, runGit, type GitRepo, type TreeEntry } from '@/lib/git/repo'
import { realInside, resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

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
  modifiedAt: string
): Promise<FileNode[]> {
  const nodes: FileNode[] = []
  for (const entry of await listTree(repo, treeish, '')) {
    if (hiddenEntry(entry.path) || entry.mode === '120000') continue
    const entryPath = prefix === '' ? entry.path : `${prefix}/${entry.path}`
    nodes.push(toNode(entry, entryPath, modifiedAt))
  }
  return sortNodes(nodes)
}

async function listGitPath(
  repo: GitRepo,
  relativePath: string
): Promise<{ file?: FileNode; entries?: FileNode[] } | null> {
  const modifiedAt = (await runGit(repo, ['log', '-1', '--format=%cI'])).trim()

  if (relativePath === '') {
    return { entries: await listGitEntries(repo, 'HEAD', '', modifiedAt) }
  }

  const matches = await listTree(repo, 'HEAD', relativePath)
  const target = matches[0]
  if (target === undefined) return null

  if (target.type === 'blob') {
    return { file: toNode(target, relativePath, modifiedAt) }
  }
  if (target.type !== 'tree') return null

  return { entries: await listGitEntries(repo, target.oid, target.path, modifiedAt) }
}

/**
 * List directory contents.
 * GET /api/fs/ls?path=/relative/path
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const relativePath = searchParams.get('path') || ''
    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo | null = loadConfig().kind === 'gitlab'
      ? { dir: workspaceRoot, env: process.env }
      : null

    if (repo !== null) {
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
    }

    const fullPath = realInside(workspaceRoot, relativePath)

    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: 'Path not found', path: relativePath }, { status: 404 })
    }

    const stats = fs.statSync(fullPath)
    if (stats.isFile()) {
      return NextResponse.json({
        path: relativePath,
        name: path.basename(relativePath),
        type: 'file',
        size: stats.size,
        modifiedAt: stats.mtime.toISOString(),
      })
    }

    const nodes: FileNode[] = []
    for (const entry of fs.readdirSync(fullPath, { withFileTypes: true })) {
      if (hiddenEntry(entry.name) || entry.isSymbolicLink()) continue

      const entryPath = relativePath ? `${relativePath}/${entry.name}` : entry.name
      const entryStats = fs.statSync(path.join(fullPath, entry.name))
      nodes.push({
        name: entry.name,
        path: entryPath,
        type: entry.isDirectory() ? 'directory' : 'file',
        size: entry.isFile() ? entryStats.size : undefined,
        modifiedAt: entryStats.mtime.toISOString(),
      })
    }

    sortNodes(nodes)

    return NextResponse.json({ path: relativePath, entries: nodes, count: nodes.length })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/fs/ls:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
