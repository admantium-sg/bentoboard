import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import { BOARD_ROOT } from '@/lib/board'
import { isPhase } from '@/lib/phases'
import { ticketFiles } from '@/lib/git/ticket-source'
import { sha256 } from '@/lib/security'
import { isSafeSegment, unsafePathStatus } from '@/lib/path-guard'
import { parseTicketMarkdown, ticketIdFromFilename } from '@/lib/parsers/ticketParser'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'
import type { KanbanTicket } from '@/lib/types'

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
    const files = await ticketFiles(workspaceRoot, `${BOARD_ROOT}/${project}`)
    const hit = files.flatMap((file) => {
      const phase = file.relativePath.split('/')[0]
      return isPhase(phase) && ticketIdFromFilename(file.filename) === id ? [{ file, phase }] : []
    })[0]
    if (hit === undefined) {
      return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
    }

    const content = hit.file.content
    const parsed = parseTicketMarkdown(content, `${BOARD_ROOT}/${project}/${hit.file.relativePath}`, {
      phase: hit.phase,
      project,
      modifiedAt: hit.file.modifiedAt,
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
