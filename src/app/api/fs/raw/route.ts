import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { MAX_IMAGE_SIZE } from '@/lib/image-assets'
import { gitPathFor, realInside, resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'
import { readWorkspaceFile, workspaceTreeishes } from '@/lib/workspace-read'

/**
 * The bytes of a file of the repository — the document editor shows them.
 * GET /api/fs/raw?path=<path>
 *
 * The content comes from the repository, not from the working copy on disk. It is
 * the way the thumbnails of the images of a document are shown.
 *
 * The commits of the workspace are read in order: `HEAD` first, the remote ref
 * of the branch second. A clone whose `HEAD` is behind the branch — the file was
 * pushed, the clone was not updated — holds the file in the second one. The
 * working copy is the last resort: the app writes a file into it before the
 * commit that holds it exists.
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

/**
 * The internals of the clone are not files of the repository.
 *
 * A path below `.git/` is the bookkeeping of the clone — the index, the refs,
 * the config of the remote. It is never a file of the repository, and the
 * working copy of the workspace holds it next to the files of the user.
 */
function isInternal(gitPath: string): boolean {
  return gitPath.split('/').some((segment) => segment === '.git')
}

/**
 * The bytes of the file in the working copy of the workspace.
 *
 * The path is resolved through the guard: a file that is not below the root of
 * the workspace is refused, a file that is not there is nothing.
 */
function readWorkingCopy(workspaceRoot: string, filePath: string): { data: Buffer } | null {
  try {
    const fullPath = realInside(workspaceRoot, filePath)
    if (!fs.statSync(fullPath).isFile()) return null
    return { data: fs.readFileSync(fullPath) }
  } catch {
    return null
  }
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
    if (isInternal(gitPath)) {
      return NextResponse.json({ error: 'File not found', path: filePath }, { status: 404 })
    }

    const treeishes = await workspaceTreeishes(repo, workspace.branch)
    const file = await readWorkspaceFile(repo, treeishes, gitPath)
    if (file === null) {
      // The working copy of the workspace: the app writes a file into it before
      // the commit that holds it exists.
      const working = readWorkingCopy(workspaceRoot, filePath)
      if (working === null) {
        console.warn(
          `The file "${filePath}" is in no commit of the workspace (${treeishes.join(', ')}) and not in the working copy`
        )
        return NextResponse.json({ error: 'File not found', path: filePath }, { status: 404 })
      }
      if (working.data.length > MAX_IMAGE_SIZE) {
        return NextResponse.json({ error: 'File too large', path: filePath, maxSize: MAX_IMAGE_SIZE }, { status: 400 })
      }
      const workingType = CONTENT_TYPES[path.extname(gitPath).toLowerCase()] ?? 'application/octet-stream'
      console.log(`fs/raw: "${filePath}" from the working copy, ${working.data.length} bytes`)
      return new NextResponse(new Uint8Array(working.data), {
        headers: {
          'content-type': workingType,
          'content-length': String(working.data.length),
          'cache-control': 'no-store',
          'x-bb-file-source': 'working-copy',
          'x-bb-file-bytes': String(working.data.length),
        },
      })
    }
    if (file.size > MAX_IMAGE_SIZE) {
      return NextResponse.json({ error: 'File too large', path: filePath, maxSize: MAX_IMAGE_SIZE }, { status: 400 })
    }

    const type = CONTENT_TYPES[path.extname(gitPath).toLowerCase()] ?? 'application/octet-stream'
    // The bytes that go out are named in the response and in the log: a browser
    // that cannot show the picture says how many bytes the route has sent.
    console.log(`fs/raw: "${filePath}" from ${file.source}, ${file.data.length} bytes of ${file.size}`)
    if (file.data.length !== file.size) {
      // The tree of the repository says how many bytes the blob holds. A blob
      // that comes back shorter — empty, usually — is a broken read: an
      // answer of `200 image/png` with no bytes shows nothing in the browser
      // and hides the cause. The route says it instead.
      console.error(
        `fs/raw: the blob ${file.oid} of "${filePath}" holds ${file.size} bytes, ${file.data.length} came back`
      )
      return NextResponse.json(
        { error: 'The file could not be read completely', path: filePath, expected: file.size, received: file.data.length },
        { status: 500 }
      )
    }
    return new NextResponse(new Uint8Array(file.data), {
      headers: {
        'content-type': type,
        'content-length': String(file.data.length),
        'cache-control': 'no-store',
        'x-bb-file-source': file.source,
        'x-bb-file-bytes': String(file.data.length),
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
