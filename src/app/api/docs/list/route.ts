import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import path from 'path'

import { categoryOfPath } from '@/lib/board'
import { DOCUMENT_ROOTS } from '@/lib/document-scope'
import { baseGitEnv, listTree, runGit, type GitRepo, type TreeEntry } from '@/lib/git/repo'
import { HttpError, httpErrorResponse, workspaceForRequest } from '@/lib/workspace-request'

interface Doc {
  path: string
  title: string
  content?: string
  category: string
  project: string
  modifiedAt: string
}

function extractTitle(filePath: string): string {
  return path.basename(filePath, path.extname(filePath))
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

/**
 * The documents of the workspace.
 *
 * Only the folders of the app are walked: the rest of the repository belongs
 * to the user and is not a document of BentoBoard.
 */
async function collectWorkspaceDocs(repo: GitRepo, entries: TreeEntry[]): Promise<void> {
  for (const root of DOCUMENT_ROOTS) {
    const matches = await listTree(repo, 'HEAD', root)
    const target = matches[0]
    if (target === undefined || target.type !== 'tree') continue
    await collectDocEntries(repo, target.oid, root, entries)
  }
}

async function listGitDocs(repo: GitRepo, categoryFilter: string | null): Promise<Doc[]> {
  const modifiedAt = (await runGit(repo, ['log', '-1', '--format=%cI'])).trim()
  const entries: TreeEntry[] = []
  await collectWorkspaceDocs(repo, entries)

  const docs: Doc[] = []
  for (const entry of entries) {
    const category = categoryOfPath(entry.path)
    if (categoryFilter !== null && category !== categoryFilter) continue

    docs.push({
      path: entry.path,
      title: extractTitle(entry.path),
      category,
      project: path.dirname(entry.path),
      modifiedAt,
    })
  }

  docs.sort((a, b) => a.path.localeCompare(b.path))
  return docs
}

/**
 * List metadata for the .md and .txt documents of the workspace.
 * GET /api/docs/list
 * GET /api/docs/list?category=<name>
 *
 * The list comes from the repository, not from the working copy on disk. Only
 * the folders of the app are walked — the files of the user are not documents.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const categoryFilter = searchParams.get('category')
    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo = { dir: workspaceRoot, env: baseGitEnv() }

    const docs = await listGitDocs(repo, categoryFilter)
    return NextResponse.json({ docs, workspace: workspaceRoot, count: docs.length })
  } catch (error) {
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in /api/docs/list:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
