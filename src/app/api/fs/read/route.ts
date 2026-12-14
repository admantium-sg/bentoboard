import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import path from 'path'

import { MAX_FILE_SIZE } from '@/lib/file-size'
import { baseGitEnv, headFile, lastCommitTime, readBlob, type GitRepo } from '@/lib/git/repo'
import { sha256 } from '@/lib/security'
import { resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceForRequest } from '@/lib/workspace-request'

/**
 * Read the content and the hash of a file — the File Explorer shows it.
 * GET /api/fs/read?path=/relative/path
 *
 * The content comes from the repository, not from the working copy on disk.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const relativePath = searchParams.get('path')

    if (typeof relativePath !== 'string' || !relativePath) {
      return NextResponse.json({ error: 'Path parameter required' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo = { dir: workspaceRoot, env: baseGitEnv() }
    const gitPath = path
      .relative(workspaceRoot, resolveInside(workspaceRoot, relativePath))
      .split(path.sep)
      .join('/')

    const file = await headFile(repo, gitPath)
    if (file === null) {
      return NextResponse.json({ error: 'File not found', path: relativePath }, { status: 404 })
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large', path: relativePath, maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const content = await readBlob(repo, file.oid)
    return NextResponse.json({
      path: relativePath,
      content,
      hash: sha256(content),
      modifiedAt: await lastCommitTime(repo),
      size: file.size,
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    console.error('Error in /api/fs/read:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
