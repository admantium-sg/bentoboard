import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { MAX_FILE_SIZE } from '@/lib/file-size'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { runGit, workingCopyDiffers, type GitRepo } from '@/lib/git/repo'
import { readJsonObject, sha256 } from '@/lib/security'
import { isSafeSegment, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { findTicketFile } from '@/lib/git/ticket-source'
import { HttpError, workspaceForRequest, workspaceGitForRequest } from '@/lib/workspace-request'

function normalizeId(rawId: string): string | null {
  const id = rawId.toUpperCase()
  return isSafeSegment(id) ? id : null
}

/**
 * Get ticket content and hash for conflict detection.
 * GET /api/kanban/ticket/[project]/[id]/content
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ project: string; id: string }> }
) {
  try {
    const { project, id: rawId } = await params
    const id = normalizeId(rawId)
    if (!isSafeSegment(project) || !id) return NextResponse.json({ error: 'Invalid project or ticket id' }, { status: 400 })

    const workspaceRoot = await workspaceForRequest(request)
    const found = await findTicketFile(workspaceRoot, `${BOARD_ROOT}/${project}`, id)
    if (found === null) return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })

    return NextResponse.json({ id, content: found.content, hash: sha256(found.content) })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/kanban/ticket/[project]/[id]/content GET:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * Update ticket content after an expected-hash conflict check.
 * POST /api/kanban/ticket/[project]/[id]/content
 * Body: { content, expectedHash }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ project: string; id: string }> }
) {
  try {
    const { project, id: rawId } = await params
    const id = normalizeId(rawId)
    if (!isSafeSegment(project) || !id) return NextResponse.json({ error: 'Invalid project or ticket id' }, { status: 400 })

    const body = await readJsonObject(request)
    const content = body?.content
    const expectedHash = body?.expectedHash
    if (typeof content !== 'string' || typeof expectedHash !== 'string') {
      return NextResponse.json({ error: 'content and expectedHash are required' }, { status: 400 })
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'Content too large', maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    return await runSerialized(workspaceRoot, async () => {
      const found = await findTicketFile(workspaceRoot, `${BOARD_ROOT}/${project}`, id)
      if (found === null) return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
      const gitPath = found.gitPath

      let mutating = false
      try {
        const currentContent = found.content
        const currentHash = sha256(currentContent)
        if (currentHash !== expectedHash) {
          return NextResponse.json({
            error: 'Conflict detected',
            message: 'File has been modified since you started editing',
            currentHash,
          }, { status: 409 })
        }

        // A change in the working copy that is not committed yet must not be lost.
        if (workingCopyDiffers(found.filePath, currentContent)) {
          return NextResponse.json({
            error: 'Conflict detected',
            message: 'The ticket has uncommitted changes',
            currentHash,
          }, { status: 409 })
        }

        fs.mkdirSync(path.dirname(found.filePath), { recursive: true })
        const tempPath = uuidTempPath(path.dirname(found.filePath), path.basename(found.filePath))
        mutating = true
        fs.writeFileSync(tempPath, content, 'utf-8')
        fs.renameSync(tempPath, found.filePath)

        const stats = fs.statSync(found.filePath)
        const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) {
          await commitAndPublish(workspace, changed, `fix(kanban): update ${project}/${id}`)
        }

        return NextResponse.json({
          success: true,
          id,
          hash: sha256(content),
          modifiedAt: stats.mtime.toISOString(),
        })
      } catch (error) {
        if (mutating) {
          await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
          await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
        }
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/kanban/ticket/[project]/[id]/content:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
