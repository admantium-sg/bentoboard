import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { MAX_IMAGE_SIZE } from '@/lib/image-assets'
import { gitPathFor, realInside, resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'
import { readWorkspaceFile, workspaceTreeishes } from '@/lib/workspace-read'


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

function isInternal(gitPath: string): boolean {
  return gitPath.split('/').some((segment) => segment === '.git')
}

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
    const repo = workspace.repo
    const gitPath = gitPathFor(workspaceRoot, resolveInside(workspaceRoot, filePath))
    if (isInternal(gitPath)) {
      return NextResponse.json({ error: 'File not found', path: filePath }, { status: 404 })
    }

    const treeishes = await workspaceTreeishes(repo, workspace.branch)
    const file = await readWorkspaceFile(repo, treeishes, gitPath)
    if (file === null) {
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
    console.log(`fs/raw: "${filePath}" from ${file.source}, ${file.data.length} bytes of ${file.size}`)
    if (file.data.length !== file.size) {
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
