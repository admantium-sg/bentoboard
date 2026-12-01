import 'server-only'
import fs from 'node:fs'
import path from 'node:path'

import { BOARD_ROOT } from '@/lib/board'
import { safeChild } from '@/lib/path-guard'
import { PHASES } from '@/lib/phases'
import { ticketIdFromFilename } from '@/lib/parsers/ticketParser'
import type { KanbanPhase } from '@/lib/types'

export interface TicketHit {
  filePath: string
  phase: KanbanPhase
  project: string
  id: string
}

export function findTicketFile(workspaceRoot: string, project: string, ticketId: string): TicketHit | null {
  const base = safeChild(path.join(workspaceRoot, BOARD_ROOT), project)
  if (!fs.existsSync(base)) return null

  for (const phase of PHASES) {
    const phasePath = safeChild(base, phase)
    if (!fs.existsSync(phasePath)) continue

    for (const file of fs.readdirSync(phasePath, { withFileTypes: true })) {
      if (!file.isFile() || file.isSymbolicLink() || !file.name.endsWith('.md')) continue
      if (ticketIdFromFilename(file.name) === ticketId) {
        return { filePath: path.join(phasePath, file.name), phase, project, id: ticketId }
      }
    }
  }
  return null
}
