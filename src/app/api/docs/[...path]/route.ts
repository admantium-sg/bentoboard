import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import path from 'path'

import { MAX_FILE_SIZE } from '@/lib/file-size'
import { writeDocument } from '@/lib/docs-write'
import { isDocumentPath } from '@/lib/document-scope'
import { lastCommitTime, headFile, readBlob, type GitRepo } from '@/lib/git/repo'
import { readJsonObject, sha256 } from '@/lib/security'
import { gitPathFor, realInside, unsafePathStatus } from '@/lib/path-guard'
import { frontmatterTitle, splitFrontmatter } from '@/lib/frontmatter'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

function docPathFrom(params: unknown): string | null {
  if (typeof params !== 'object' || params === null || !('path' in params)) return null
  const segments = params.path
  if (!Array.isArray(segments) || segments.length === 0 || !segments.every((s) => typeof s === 'string')) return null
  return segments.join('/')
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const docPath = docPathFrom(await params)
    if (!docPath) return NextResponse.json({ error: 'Invalid doc path' }, { status: 400 })

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, docPath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    if (!isDocumentPath(gitPath)) {
      return NextResponse.json({ error: 'Document is outside the workspace', path: docPath }, { status: 403 })
    }

    const file = await headFile(repo, gitPath)
    if (file === null) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 })
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large', path: docPath, maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const content = await readBlob(repo, file.oid)
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large', path: docPath, maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const firstLine = content.split('\n')[0]
    const heading = firstLine.startsWith('# ') ? firstLine.slice(2).trim() : null
    const { fields } = splitFrontmatter(content)
    const title = frontmatterTitle(fields, heading ?? path.basename(docPath, '.md'))

    return NextResponse.json({
      path: docPath,
      title,
      content,
      hash: sha256(content),
      modifiedAt: await lastCommitTime(repo),
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in /api/docs/[...path] GET:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const docPath = docPathFrom(await params)
    if (!docPath) return NextResponse.json({ error: 'Invalid doc path' }, { status: 400 })

    const body = await readJsonObject(request)
    if (!body || typeof body.content !== 'string') {
      return NextResponse.json({ error: 'content is required' }, { status: 400 })
    }
    const content = body.content
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'Content too large', maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, docPath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    if (!isDocumentPath(gitPath)) {
      return NextResponse.json({ error: 'Document is outside the workspace', path: docPath }, { status: 403 })
    }

    try {
      const expectedHash = typeof body.expectedHash === 'string' ? body.expectedHash : undefined
      const written = await writeDocument(workspace, docPath, content, expectedHash)
      return NextResponse.json({
        success: true,
        path: docPath,
        hash: written.hash,
        modifiedAt: written.modifiedAt,
      })
    } catch (error) {
      if (error instanceof HttpError && error.status === 409) {
        const current = await headFile(repo, gitPath)
        const currentContent = current === null ? '' : await readBlob(repo, current.oid)
        return NextResponse.json(
          { error: 'Conflict detected', message: error.message, currentHash: sha256(currentContent) },
          { status: 409 }
        )
      }
      throw error
    }
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in /api/docs/[...path] POST:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
