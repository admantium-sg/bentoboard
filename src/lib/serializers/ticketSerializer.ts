import type { KanbanTicket, KanbanPhase } from '@/lib/types'

/**
 * Add a phase history entry to a ticket.
 */
export function addPhaseHistoryEntry(
  ticket: KanbanTicket,
  newPhase: KanbanPhase,
  notes?: string
): KanbanTicket {
  const timestamp = new Date()
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d{3}Z$/, '')

  return {
    ...ticket,
    phase: newPhase,
    phaseHistory: [
      { phase: newPhase, date: timestamp, notes },
      ...ticket.phaseHistory,
    ],
  }
}
