import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { MAX_FILE_SIZE } from '@/lib/file-size'
import { loadConfig } from '@/lib/git/config'
import { runSerialized } from '@/lib/git/queue'
import { commitPaths, runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject, sha256 } from '@/lib/security'
import { gitPathFor, isSafeSegment, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { findTicketFile } from '@/lib/ticket-lookup'
import { ticketFiles } from '@/lib/git/ticket-source'
import { ticketIdFromFilename } from '@/lib/parsers/ticketParser'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

async function findTicketContent(
  workspaceRoot: string,
  project: string,
  id: string
): Promise<{ filePath: string; content: string } | null> {
  const hit = findTicketFile(workspaceRoot, project, id)
  if (hit !== null) {
    return { filePath: hit.filePath, content: fs.readFileSync(hit.filePath, 'utf-8') }
  }

  const files = await ticketFiles(workspaceRoot, `${BOARD_ROOT}/${project}`)
  const match = files.find((file) => ticketIdFromFilename(file.filename) === id)
  if (match === undefined) return null
  return {
    filePath: path.join(workspaceRoot, BOARD_ROOT, project, match.relativePath),
    content: match.content,
  }
}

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
    const found = await findTicketContent(workspaceRoot, project, id)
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

    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo | null = loadConfig().kind === 'github'
      ? { dir: workspaceRoot, env: process.env }
      : null
    let gitPath = ''
    return await runSerialized(workspaceRoot, async () => {
      const found = await findTicketContent(workspaceRoot, project, id)
      if (found === null) return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
      gitPath = gitPathFor(workspaceRoot, found.filePath)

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

        fs.mkdirSync(path.dirname(found.filePath), { recursive: true })
        const tempPath = uuidTempPath(path.dirname(found.filePath), path.basename(found.filePath))
        mutating = true
        fs.writeFileSync(tempPath, content, 'utf-8')
        fs.renameSync(tempPath, found.filePath)

        const stats = fs.statSync(found.filePath)
        if (repo !== null) {
          const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
          const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
          if (changed.length > 0) {
            await commitPaths(repo, changed, `fix(kanban): update ${project}/${id}`)
          }
        }

        return NextResponse.json({
          success: true,
          id,
          hash: sha256(content),
          modifiedAt: stats.mtime.toISOString(),
        })
      } catch (error) {
        if (mutating && repo !== null) {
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
