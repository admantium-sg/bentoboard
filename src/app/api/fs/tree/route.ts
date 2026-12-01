import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { buildTree, isHiddenName, type TreeEntryInput } from '@/lib/file-tree'
import { loadConfig } from '@/lib/git/config'
import { listTreeRecursiveWithDirs, type GitRepo } from '@/lib/git/repo'
import { realInside, resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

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
    const repo: GitRepo | null = loadConfig().kind === 'github'
      ? { dir: workspaceRoot, env: process.env }
      : null

    if (repo !== null) {
      const gitPath = path.relative(workspaceRoot, resolveInside(workspaceRoot, relativePath))
        .split(path.sep)
        .join('/')
      const prefix = gitPath === '' ? '' : `${gitPath}/`

      const entries = await listTreeRecursiveWithDirs(repo, 'HEAD', gitPath)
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
        items.push({ path: entryPath, type: 'file', size: entry.size })
      }

      return NextResponse.json({
        path: gitPath,
        tree: buildTree(items),
        count: items.length,
      })
    }

    const fullPath = realInside(workspaceRoot, relativePath)
    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: 'Path not found', path: relativePath }, { status: 404 })
    }

    const items: TreeEntryInput[] = []
    walk(fullPath, relativePath, items)

    return NextResponse.json({
      path: relativePath,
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

/** Collect every file and folder below a directory, relative to the workspace root. */
function walk(directory: string, relative: string, items: TreeEntryInput[]): void {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (isHiddenName(entry.name) || entry.isSymbolicLink()) continue

    const entryPath = relative === '' ? entry.name : `${relative}/${entry.name}`
    const fullPath = path.join(directory, entry.name)

    if (entry.isDirectory()) {
      items.push({ path: entryPath, type: 'directory' })
      walk(fullPath, entryPath, items)
      continue
    }
    if (!entry.isFile()) continue

    items.push({ path: entryPath, type: 'file', size: fs.statSync(fullPath).size })
  }
}
