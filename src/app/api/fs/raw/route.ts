import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import path from 'path'

import { readRepositoryFile } from '@/lib/git/repo'
import { MAX_IMAGE_SIZE } from '@/lib/image-assets'
import { gitPathFor, resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

/**
 * The bytes of a file of the repository — the document editor shows them.
 * GET /api/fs/raw?path=<path>
 *
 * The content comes from the repository, not from the working copy on disk. It is
 * the way the thumbnails of the images of a document are shown.
 */

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const filePath = searchParams.get('path')
    if (!filePath) return NextResponse.json({ error: 'Path parameter required' }, { status: 400 })

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    // Use the workspace handle: Git may need its credentials to fetch a missing blob.
    const repo = workspace.repo
    // The path of the file in the repository, the way the list of the
    // attachments computes it: the route serves the bytes of the file that
    // the list names.
    const gitPath = gitPathFor(workspaceRoot, resolveInside(workspaceRoot, filePath))

    const file = await readRepositoryFile(repo, gitPath)
    if (file === null) return NextResponse.json({ error: 'File not found', path: filePath }, { status: 404 })
    if (file.size > MAX_IMAGE_SIZE) {
      return NextResponse.json({ error: 'File too large', path: filePath, maxSize: MAX_IMAGE_SIZE }, { status: 400 })
    }

    const type = CONTENT_TYPES[path.extname(gitPath).toLowerCase()] ?? 'application/octet-stream'
    return new NextResponse(new Uint8Array(file.data), {
      headers: {
        'content-type': type,
        'cache-control': 'no-store',
      },
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) return httpErrorResponse(error)
    console.error('Error in /api/fs/raw:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
