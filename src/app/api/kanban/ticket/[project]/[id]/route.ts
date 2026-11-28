import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { PHASES } from '@/lib/phases'
import { sha256 } from '@/lib/security'
import { isSafeSegment, safeChild, unsafePathStatus } from '@/lib/path-guard'
import { parseTicketMarkdown, ticketIdFromFilename } from '@/lib/parsers/ticketParser'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'
import type { KanbanPhase, KanbanTicket } from '@/lib/types'

interface TicketHit {
  filePath: string
  phase: KanbanPhase
  project: string
}

function findTicketFile(workspaceRoot: string, project: string, ticketId: string): TicketHit | null {
  const base = safeChild(path.join(workspaceRoot, 'kanban'), project)
  if (!fs.existsSync(base)) return null

  for (const phase of PHASES) {
    const phasePath = safeChild(base, phase)
    if (!fs.existsSync(phasePath)) continue

    for (const file of fs.readdirSync(phasePath, { withFileTypes: true })) {
      if (!file.isFile() || file.isSymbolicLink() || !file.name.endsWith('.md')) continue
      if (ticketIdFromFilename(file.name) === ticketId) {
        return { filePath: path.join(phasePath, file.name), phase, project }
      }
    }
  }
  return null
}

/**
 * Get one ticket and its content hash.
 * GET /api/kanban/ticket/[project]/[id]
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ project: string; id: string }> }
) {
  try {
    const { project, id: rawId } = await params
    const id = rawId.toUpperCase()
    if (!isSafeSegment(project) || !isSafeSegment(id)) {
      return NextResponse.json({ error: 'Invalid project or ticket id' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    const hit = findTicketFile(workspaceRoot, project, id)
    if (!hit) {
      return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
    }

    const content = fs.readFileSync(hit.filePath, 'utf-8')
    const stats = fs.statSync(hit.filePath)
    const parsed = parseTicketMarkdown(content, hit.filePath, {
      phase: hit.phase,
      project: hit.project,
      modifiedAt: stats.mtime.toISOString(),
    })
    if (!parsed.ticket) return NextResponse.json({ error: 'Invalid ticket content' }, { status: 500 })

    const ticket: KanbanTicket & { hash: string } = { ...parsed.ticket, hash: sha256(content) }
    return NextResponse.json({ id, ticket })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/kanban/ticket/[project]/[id]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
