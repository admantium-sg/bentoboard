import { describe, it, expect } from 'vitest'
import { addPhaseHistoryEntry } from '../lib/serializers/ticketSerializer'
import type { KanbanTicket } from '../lib/types'

describe('ticketSerializer', () => {
  const sampleTicket: KanbanTicket = {
    id: 'DASH-019',
    project: 'openclaw-kanban-dashboard',
    acronym: 'DASH',
    number: 19,
    title: 'Dark Mode',
    description: 'Add dark mode toggle for the dashboard.',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    priority: 'low',
    metadata: {},
    phase: 'backlog' as const,
    phaseHistory: [
      { phase: 'backlog' as const, date: '2026-04-20 18:24:00', notes: 'Self-drafted' },
    ],
    attempts: [],
    symbol: undefined,
    filePath: '/workspace/projects/project/backlog/DASH-019-dark-mode.md',
    modifiedAt: '2026-04-20T18:24:00Z',
  }

  describe('addPhaseHistoryEntry', () => {
    it('should add new phase entry to history', () => {
      const updated = addPhaseHistoryEntry(sampleTicket, 'to-do' as const, 'Moving to todo')
      expect(updated.phase).toBe('to-do')
      expect(updated.phaseHistory.length).toBeGreaterThan(sampleTicket.phaseHistory.length)
    })

    it('writes one seconds field in the history date', () => {
      const updated = addPhaseHistoryEntry(sampleTicket, 'to-do' as const)

      expect(updated.phaseHistory[0].date).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    })

    it('should add entry without notes', () => {
      const updated = addPhaseHistoryEntry(sampleTicket, 'in-progress' as const)
      expect(updated.phase).toBe('in-progress')
    })
  })
})
