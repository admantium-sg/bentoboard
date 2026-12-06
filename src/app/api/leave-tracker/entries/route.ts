import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { writeDocument } from '@/lib/docs-write'
import { isDoneContent, markDoneContent, markOpenContent } from '@/lib/done-marker'
import { headFile, readBlob, type GitRepo } from '@/lib/git/repo'
import { contentMd5, getEntry, keepDone, recordStatus } from '@/lib/leave-tracker'
import { readJsonObject, sha256 } from '@/lib/security'
import { HttpError, httpErrorResponse, workspaceForRequest, workspaceGitForRequest } from '@/lib/workspace-request'
import { gitPathFor, realInside, unsafePathStatus } from '@/lib/path-guard'

/**
 * GET /api/leave-tracker/entries?path=/relative/path
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const filePath = searchParams.get('path')
    const workspaceRoot = await workspaceForRequest(request)

    if (filePath !== null) {
      if (!filePath) return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
      realInside(workspaceRoot, filePath)
      return NextResponse.json({ entry: getEntry(workspaceRoot, filePath) })
    }

    return NextResponse.json({ entries: [] })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in leave-tracker entries GET:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * POST /api/leave-tracker/entries
 * Body: { action: 'done' | 'open' | 'keep-done', path: string }
 *
 * Marking a file done writes `status: done` into its frontmatter and writes the
 * file through the document path, so the marker is committed and pushed with the
 * rest of the document. The local database keeps the hash that tells a modified
 * file from an untouched one.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body || typeof body.action !== 'string' || typeof body.path !== 'string' || !body.path) {
      return NextResponse.json({ error: 'action and path required' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, body.path)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    if (body.action === 'done' || body.action === 'open') {
      if (!gitPath.toLowerCase().endsWith('.md')) {
        return NextResponse.json(
          { error: 'Only a markdown file can be marked done' },
          { status: 400 }
        )
      }

      const file = await headFile(repo, gitPath)
      if (file === null) {
        return NextResponse.json(
          { error: `File not found in the repository: ${body.path}` },
          { status: 404 }
        )
      }

      const content = await readBlob(repo, file.oid)
      const next = body.action === 'done' ? markDoneContent(content) : markOpenContent(content)

      // The marker is already there: the file is in the wanted state.
      if (next === content) {
        return NextResponse.json({
          entry: getEntry(workspaceRoot, body.path),
          done: isDoneContent(content),
          hash: sha256(content),
          path: body.path,
        })
      }

      const written = await writeDocument(workspace, body.path, next, sha256(content))

      // The local database is bookkeeping: a failure to write it must not undo
      // the marker that is already in the file.
      let entry = null
      try {
        entry = recordStatus(
          workspaceRoot,
          body.path,
          body.action === 'done' ? 'done' : 'open',
          contentMd5(next)
        )
      } catch (error) {
        console.error('The leave tracker could not be updated:', error)
      }

      return NextResponse.json({
        entry,
        done: body.action === 'done',
        hash: written.hash,
        path: body.path,
      })
    }

    if (body.action === 'keep-done') {
      const file = await headFile(repo, gitPath)
      if (file === null) {
        return NextResponse.json(
          { error: `File not found in the repository: ${body.path}` },
          { status: 404 }
        )
      }
      const entry = await keepDone(workspaceRoot, body.path)
      return NextResponse.json({ entry })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    // The user gets the real reason: a failed mark has to say why.
    console.error('Error in leave-tracker entries POST:', error)
    const reason = error instanceof Error ? error.message : 'Internal server error'
    return NextResponse.json({ error: reason }, { status: 500 })
  }
}
