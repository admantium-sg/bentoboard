import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headHasPath, runGit, workingCopyDiffers, type GitRepo } from '@/lib/git/repo'
import { isPhase } from '@/lib/phases'
import { readJsonObject } from '@/lib/security'
import { isSafeSegment, safeChild, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { findTicketFile, laneTickets } from '@/lib/git/ticket-source'
import { parseTicketName } from '@/lib/parsers/ticketParser'
import { isTerminalPhase, nextLaneRank, setTicketOrder } from '@/lib/kanban-order'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'
import type { KanbanPhase } from '@/lib/types'

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function updatePhaseHistory(content: string, newPhase: KanbanPhase, notes: string): string {
  const timestamp = new Date().toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '')
  const cell = escapeCell(notes)
  const lines = content.split('\n')
  let phaseHistoryIndex = -1
  let insertIndex = -1

  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === '## Phase History') phaseHistoryIndex = i
    if (phaseHistoryIndex >= 0 && lines[i].includes('|-------|')) {
      insertIndex = i + 1
      break
    }
  }

  if (insertIndex >= 0) {
    lines.splice(insertIndex, 0, `| ${newPhase} | ${timestamp} | ${cell} |`)
    return lines.join('\n')
  }

  let attemptsIndex = lines.findIndex((line) => line === '## Attempts')
  if (attemptsIndex < 0) attemptsIndex = lines.length
  lines.splice(attemptsIndex, 0, '', '## Phase History', '| Phase | Date | Notes |', '|-------|------|-------|', `| ${newPhase} | ${timestamp} | ${cell} |`)
  return lines.join('\n')
}

/**
 * Move a ticket between phase directories.
 * POST /api/kanban/ticket/[project]/[id]/phase
 * Body: { phase, notes? }
 */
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

    const { phase, notes } = body
    if (!isPhase(phase) || (typeof notes !== 'undefined' && typeof notes !== 'string')) {
      return NextResponse.json({ error: 'Valid phase and optional notes are required' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    return await runSerialized(workspaceRoot, async () => {
      const ticketInfo = await findTicketFile(workspaceRoot, `${BOARD_ROOT}/${project}`, id)
      if (!ticketInfo) return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
      if (!isPhase(ticketInfo.phase)) {
        return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
      }
      if (ticketInfo.phase === phase) {
        return NextResponse.json({ success: true, id, phase, message: 'Ticket already in this phase' })
      }

      // A change in the working copy that is not committed yet must not be lost.
      // The move writes the content of HEAD into the new lane — the refusal
      // comes before the move, so the file keeps its place and its content.
      if (workingCopyDiffers(ticketInfo.filePath, ticketInfo.content)) {
        return NextResponse.json({
          error: 'Conflict detected',
          message: 'The ticket has uncommitted changes',
          project,
          id,
        }, { status: 409 })
      }

      const base = safeChild(path.join(workspaceRoot, BOARD_ROOT), project)
      const targetDir = safeChild(base, phase)
      const targetPath = path.join(targetDir, ticketInfo.filename)
      const oldGitPath = ticketInfo.gitPath
      const targetGitPath = `${BOARD_ROOT}/${project}/${phase}/${ticketInfo.filename}`

      let moved = false
      let tempPath: string | undefined
      try {
        try {
          fs.lstatSync(targetPath)
          return NextResponse.json({ error: 'Target ticket already exists', id }, { status: 409 })
        } catch (error) {
          if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
        }
        if (await headHasPath(repo, targetGitPath)) {
          return NextResponse.json({ error: 'Target ticket already exists', id }, { status: 409 })
        }

        const content = ticketInfo.content
        // Every row carries a note: the note of the request when the move brings
        // one, otherwise the phase the ticket came from. A row without a note
        // hides the reason of a return (the gate of the board).
        const note = notes && notes.trim() !== '' ? notes : `moved from ${ticketInfo.phase} to ${phase}`
        let updatedContent = updatePhaseHistory(content, phase, note)
        if (!isTerminalPhase(phase)) {
          // The card lands on top of its new lane: it gets the largest key of
          // the lane plus one, in the same write as the phase history. A card
          // that comes back from `done` gets a fresh rank this way.
          const lane = await laneTickets(repo, project, phase)
          const fallback = parseTicketName(ticketInfo.filename)?.number ?? 0
          updatedContent = setTicketOrder(updatedContent, nextLaneRank(lane, fallback))
        }
        if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true })
        if (!fs.existsSync(ticketInfo.filePath)) {
          // The working copy is behind the repository, write the ticket back first.
          fs.mkdirSync(path.dirname(ticketInfo.filePath), { recursive: true })
          fs.writeFileSync(ticketInfo.filePath, content, 'utf-8')
        }
        // Move first, then replace the moved file through a temp file, so the ticket is
        // never left half written.
        fs.renameSync(ticketInfo.filePath, targetPath)
        moved = true
        tempPath = uuidTempPath(targetDir, path.basename(targetPath))
        fs.writeFileSync(tempPath, updatedContent, 'utf-8')
        fs.renameSync(tempPath, targetPath)
        tempPath = undefined

        const stats = fs.statSync(targetPath)
        const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', oldGitPath, targetGitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) {
          await commitAndPublish(workspace, changed, `fix(kanban): move ${project}/${id} to ${phase}`)
        }

        return NextResponse.json({
          success: true,
          id,
          fromPhase: ticketInfo.phase,
          toPhase: phase,
          notes: note,
          filePath: targetPath,
          modifiedAt: stats.mtime.toISOString(),
        })
      } catch (error) {
        if (tempPath !== undefined) fs.rmSync(tempPath, { force: true })
        if (moved) {
          await runGit(repo, ['reset', 'HEAD', '--', oldGitPath, targetGitPath]).catch(() => '')
          await runGit(repo, ['checkout', 'HEAD', '--', oldGitPath]).catch(() => '')
          fs.rmSync(targetPath, { force: true })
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
    console.error('Error in /api/kanban/ticket/[project]/[id]/phase:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
