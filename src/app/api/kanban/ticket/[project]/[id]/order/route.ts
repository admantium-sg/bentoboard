import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { runGit, workingCopyDiffers, type GitRepo } from '@/lib/git/repo'
import { isPhase } from '@/lib/phases'
import { readJsonObject } from '@/lib/security'
import { isSafeSegment, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { findTicketFile, laneTickets, type LaneTicket } from '@/lib/git/ticket-source'
import {
  ORDER_GAP_THRESHOLD,
  isTerminalPhase,
  laneWithCardAt,
  neighbourGap,
  normalizeLaneOrder,
  orderForIndex,
  setTicketOrder,
  sortLaneTickets,
} from '@/lib/kanban-order'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

interface Write {
  filePath: string
  gitPath: string
  content: string
  headContent: string
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ project: string; id: string }> }
) {
  try {
    const { project, id: rawId } = await params
    const id = rawId.toUpperCase()
    if (!isSafeSegment(project) || !isSafeSegment(id)) {
      return NextResponse.json({ error: 'Invalid project or ticket id' }, { status: 400 })
    }

    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { index } = body
    if (typeof index !== 'number' || !Number.isFinite(index) || index < 0) {
      return NextResponse.json({ error: 'A valid index is required' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo

    return await runSerialized(workspaceRoot, async () => {
      const ticketInfo = await findTicketFile(workspaceRoot, `${BOARD_ROOT}/${project}`, id)
      if (!ticketInfo || !isPhase(ticketInfo.phase)) {
        return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
      }

      const phase = ticketInfo.phase
      if (isTerminalPhase(phase)) {
        return NextResponse.json(
          { error: 'The order of the terminal lanes is the date of the lane', project, id, phase },
          { status: 400 }
        )
      }

      const lane = sortLaneTickets(await laneTickets(repo, project, phase))
      const moved = lane.find((ticket) => ticket.id === id)
      if (!moved) {
        return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
      }

      const targetIndex = Math.max(0, Math.min(Math.floor(index), lane.length - 1))
      const order = orderForIndex(lane, moved, targetIndex)
      const gap = neighbourGap(lane, moved, targetIndex, order)

      const writes: Write[] = []
      let normalized = false
      if (gap < ORDER_GAP_THRESHOLD) {
        normalized = true
        const ranked = normalizeLaneOrder(laneWithCardAt(lane, moved, targetIndex))
        for (const entry of ranked) {
          writes.push({
            filePath: entry.ticket.filePath,
            gitPath: gitPathOf(entry.ticket),
            content: setTicketOrder(entry.ticket.content, entry.order),
            headContent: entry.ticket.content,
          })
        }
      } else {
        writes.push({
          filePath: moved.filePath,
          gitPath: gitPathOf(moved),
          content: setTicketOrder(moved.content, order),
          headContent: moved.content,
        })
      }

      const changed = writes.find((write) => workingCopyDiffers(write.filePath, write.headContent))
      if (changed) {
        return NextResponse.json({
          error: 'Conflict detected',
          message: 'The ticket has uncommitted changes',
          file: path.basename(changed.filePath),
          project,
          id,
        }, { status: 409 })
      }

      const backups = writes.map((write) => ({
        filePath: write.filePath,
        content: fs.existsSync(write.filePath) ? fs.readFileSync(write.filePath, 'utf-8') : null,
      }))

      try {
        for (const write of writes) {
          const dir = path.dirname(write.filePath)
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
          const tempPath = uuidTempPath(dir, path.basename(write.filePath))
          try {
            fs.writeFileSync(tempPath, write.content, 'utf-8')
            fs.renameSync(tempPath, write.filePath)
          } catch (error) {
            fs.rmSync(tempPath, { force: true })
            throw error
          }
        }

        const gitPaths = writes.map((write) => write.gitPath)
        const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', ...gitPaths])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) {
          await commitAndPublish(workspace, changed, `feat(kanban): reorder ${project}/${id}`)
        }

        return NextResponse.json({
          success: true,
          id,
          phase,
          order,
          normalized,
          changed: changed.length,
        })
      } catch (error) {
        await runGit(repo, ['reset', 'HEAD', '--', ...writes.map((write) => write.gitPath)]).catch(() => '')
        for (const backup of backups) {
          if (backup.content === null) {
            fs.rmSync(backup.filePath, { force: true })
          } else {
            fs.writeFileSync(backup.filePath, backup.content, 'utf-8')
          }
        }
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return httpErrorResponse(error)
    }
    console.error('Error in /api/kanban/ticket/[project]/[id]/order:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

function gitPathOf(ticket: LaneTicket): string {
  return `${BOARD_ROOT}/${ticket.project}/${ticket.phase}/${path.basename(ticket.filePath)}`
}
