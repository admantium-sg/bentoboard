import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { loadConfig } from '@/lib/git/config'
import { runSerialized } from '@/lib/git/queue'
import { commitPaths, runGit, type GitRepo } from '@/lib/git/repo'
import { PHASES, isPhase } from '@/lib/phases'
import { readJsonObject } from '@/lib/security'
import { gitPathFor, isSafeSegment, safeChild, unsafePathStatus } from '@/lib/path-guard'
import { ticketIdFromFilename } from '@/lib/parsers/ticketParser'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'
import type { KanbanPhase } from '@/lib/types'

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

function updatePhaseHistory(content: string, newPhase: KanbanPhase, notes?: string): string {
  const timestamp = new Date().toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '')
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
    lines.splice(insertIndex, 0, `| ${newPhase} | ${timestamp} | ${notes || ''} |`)
    return lines.join('\n')
  }

  let attemptsIndex = lines.findIndex((line) => line === '## Attempts')
  if (attemptsIndex < 0) attemptsIndex = lines.length
  lines.splice(attemptsIndex, 0, '', '## Phase History', '| Phase | Date | Notes |', '|-------|------|-------|', `| ${newPhase} | ${timestamp} | ${notes || ''} |`)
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

    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo | null = loadConfig().kind === 'gitlab'
      ? { dir: workspaceRoot, env: process.env }
      : null
    const ticketInfo = findTicketFile(workspaceRoot, project, id)
    if (!ticketInfo) return NextResponse.json({ error: 'Ticket not found', project, id }, { status: 404 })
    if (ticketInfo.phase === phase) {
      return NextResponse.json({ success: true, id, phase, message: 'Ticket already in this phase' })
    }

    const base = safeChild(path.join(workspaceRoot, 'kanban'), project)
    const targetDir = safeChild(base, phase)
    const targetPath = path.join(targetDir, path.basename(ticketInfo.filePath))
    const oldGitPath = gitPathFor(workspaceRoot, ticketInfo.filePath)
    const targetGitPath = gitPathFor(workspaceRoot, targetPath)

    return await runSerialized(async () => {
      let moved = false
      try {
        if (repo !== null) {
          await runGit(repo, ['checkout', 'HEAD', '--', oldGitPath]).catch(() => '')
          await runGit(repo, ['checkout', 'HEAD', '--', targetGitPath]).catch(() => '')
        }
        try {
          fs.lstatSync(targetPath)
          return NextResponse.json({ error: 'Target ticket already exists', id }, { status: 409 })
        } catch (error) {
          if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
        }

        const content = fs.readFileSync(ticketInfo.filePath, 'utf-8')
        const updatedContent = updatePhaseHistory(content, phase, notes)
        if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true })
        fs.writeFileSync(ticketInfo.filePath, updatedContent, 'utf-8')
        fs.renameSync(ticketInfo.filePath, targetPath)
        moved = true

        const stats = fs.statSync(targetPath)
        if (repo !== null) {
          const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', oldGitPath, targetGitPath])
          const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
          if (changed.length > 0) {
            await commitPaths(repo, changed, `fix(kanban): move ${project}/${id} to ${phase}`)
          }
        }

        return NextResponse.json({
          success: true,
          id,
          fromPhase: ticketInfo.phase,
          toPhase: phase,
          notes,
          filePath: targetPath,
          modifiedAt: stats.mtime.toISOString(),
        })
      } catch (error) {
        if (moved) {
          if (repo !== null) {
            await runGit(repo, ['reset', 'HEAD', '--', oldGitPath, targetGitPath]).catch(() => '')
            await runGit(repo, ['checkout', 'HEAD', '--', oldGitPath]).catch(() => '')
            fs.rmSync(targetPath, { force: true })
          } else {
            fs.renameSync(targetPath, ticketInfo.filePath)
          }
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
    console.error('Error in /api/kanban/ticket/[project]/[id]/phase:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
