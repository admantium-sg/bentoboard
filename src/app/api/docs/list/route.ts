import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { loadConfig } from '@/lib/git/config'
import { listTree, readBlob, runGit, type GitRepo, type TreeEntry } from '@/lib/git/repo'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

interface Doc {
  path: string
  title: string
  content: string
  category: string
  project: string
  modifiedAt: string
}

const PREVIEW_LENGTH = 512

function extractTitle(filePath: string, content: string): string {
  const heading = content.split('\n').find((line) => line.startsWith('# '))
  return heading ? heading.slice(2).trim() : path.basename(filePath, path.extname(filePath))
}

function isDocument(filePath: string): boolean {
  return ['.md', '.txt'].includes(path.extname(filePath).toLowerCase())
}

function isHidden(filePath: string): boolean {
  return filePath.split('/').some((segment) => segment.startsWith('.'))
}

async function collectDocEntries(
  repo: GitRepo,
  treeish: string,
  prefix: string,
  entries: TreeEntry[]
): Promise<void> {
  for (const entry of await listTree(repo, treeish, '')) {
    const entryPath = prefix === '' ? entry.path : `${prefix}/${entry.path}`
    if (isHidden(entryPath)) continue

    if (entry.type === 'tree') {
      await collectDocEntries(repo, entry.oid, entryPath, entries)
      continue
    }
    if (entry.type !== 'blob' || entry.mode === '120000' || !isDocument(entryPath)) continue
    entries.push({ ...entry, path: entryPath })
  }
}

async function listGitDocs(repo: GitRepo, categoryFilter: string | null): Promise<Doc[]> {
  const modifiedAt = (await runGit(repo, ['log', '-1', '--format=%cI'])).trim()
  const entries: TreeEntry[] = []
  await collectDocEntries(repo, 'HEAD', '', entries)

  const docs: Doc[] = []
  for (const entry of entries) {
    const category = entry.path.split('/')[0] ?? ''
    if (categoryFilter !== null && category !== categoryFilter) continue

    const content = Buffer.from(await readBlob(repo, entry.oid), 'utf8')
      .subarray(0, PREVIEW_LENGTH)
      .toString('utf8')
    docs.push({
      path: entry.path,
      title: extractTitle(entry.path, content),
      content,
      category,
      project: path.dirname(entry.path),
      modifiedAt,
    })
  }

  docs.sort((a, b) => a.path.localeCompare(b.path))
  return docs
}

function scanDirectory(dirPath: string, workspaceRoot: string, docs: Doc[]): void {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
    const fullPath = path.join(dirPath, entry.name)

    if (entry.isDirectory()) {
      scanDirectory(fullPath, workspaceRoot, docs)
      continue
    }
    if (!entry.isFile() || !isDocument(entry.name)) continue

    let stats: fs.Stats
    try {
      stats = fs.statSync(fullPath)
    } catch {
      continue
    }

    let content = ''
    try {
      const fd = fs.openSync(fullPath, 'r')
      const buffer = Buffer.alloc(PREVIEW_LENGTH)
      const bytesRead = fs.readSync(fd, buffer, 0, PREVIEW_LENGTH, 0)
      fs.closeSync(fd)
      content = buffer.toString('utf-8', 0, bytesRead).slice(0, PREVIEW_LENGTH)
    } catch {
      continue
    }

    const relPath = path.relative(workspaceRoot, fullPath)
    docs.push({
      path: relPath,
      title: extractTitle(fullPath, content),
      content,
      category: relPath.split(path.sep)[0] ?? '',
      project: path.dirname(relPath),
      modifiedAt: stats.mtime.toISOString(),
    })
  }
}

/**
 * List short previews of .md and .txt documents in workspace subdirectories.
 * GET /api/docs/list
 * GET /api/docs/list?category=<name>
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const categoryFilter = searchParams.get('category')
    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo | null = loadConfig().kind === 'gitlab'
      ? { dir: workspaceRoot, env: process.env }
      : null

    if (repo !== null) {
      const docs = await listGitDocs(repo, categoryFilter)
      return NextResponse.json({ docs, workspace: workspaceRoot, count: docs.length })
    }

    if (!fs.existsSync(workspaceRoot)) {
      return NextResponse.json({ docs: [], workspace: workspaceRoot, message: 'Workspace not found' })
    }

    const docs: Doc[] = []
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(workspaceRoot, { withFileTypes: true })
    } catch {
      return NextResponse.json({ docs: [], workspace: workspaceRoot })
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      if (categoryFilter !== null && entry.name !== categoryFilter) continue
      scanDirectory(path.join(workspaceRoot, entry.name), workspaceRoot, docs)
    }

    docs.sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime())
    return NextResponse.json({ docs, workspace: workspaceRoot, count: docs.length })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/docs/list:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
