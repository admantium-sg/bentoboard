import { describe, it, expect } from 'vitest'

import {
  ORDER_GAP_THRESHOLD,
  effectiveRank,
  formatOrder,
  isTerminalPhase,
  laneEntryTime,
  metadataRank,
  neighbourGap,
  newestPhaseEntries,
  nextLaneRank,
  normalizeLaneOrder,
  orderForIndex,
  parsePhaseDate,
  parseRank,
  seedLaneOrder,
  setOrderInMetadata,
  sortLaneTickets,
  sortTicketsByLane,
} from '../lib/kanban-order'
import type { KanbanTicket } from '../lib/types'

function makeTicket(overrides: Partial<KanbanTicket> & { number: number }): KanbanTicket {
  const number = overrides.number
  const padded = String(number).padStart(3, '0')
  return {
    id: `DASH-${padded}`,
    project: 'dashboard',
    acronym: 'DASH',
    title: `Ticket ${number}`,
    description: '',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    metadata: {},
    phase: 'backlog',
    phaseHistory: [],
    attempts: [],
    filePath: `/workspace/bentoboard/projects/dashboard/backlog/DASH-${padded}.md`,
    modifiedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

describe('kanban-order: the rank of a card', () => {
  it('reads the rank out of the metadata section', () => {
    expect(metadataRank(makeTicket({ number: 7, metadata: { Order: '20.5' } }))).toBe(20.5)
  })

  it('falls back to the ticket number when the card has no rank', () => {
    expect(metadataRank(makeTicket({ number: 19 }))).toBeNull()
    expect(effectiveRank(makeTicket({ number: 19 }))).toBe(19)
  })

  it('ignores a rank that is not a number', () => {
    expect(parseRank('abc')).toBeNull()
    expect(parseRank('')).toBeNull()
    expect(parseRank('12abc')).toBeNull()
    expect(parseRank('20.5')).toBe(20.5)
    const broken = makeTicket({ number: 19, metadata: { Order: 'not a number' } })
    expect(metadataRank(broken)).toBeNull()
    expect(effectiveRank(broken)).toBe(19)
  })
})

describe('kanban-order: the sort of a lane', () => {
  it('sorts a card without a rank by its ticket number', () => {
    const lane = [
      makeTicket({ number: 19 }),
      makeTicket({ number: 21 }),
      makeTicket({ number: 20 }),
    ]
    expect(sortLaneTickets(lane).map((ticket) => ticket.number)).toEqual([21, 20, 19])
  })

  it('sorts a card with a rank by its rank, a larger rank sits higher', () => {
    const lane = [
      makeTicket({ number: 19, metadata: { Order: '5' } }),
      makeTicket({ number: 20, metadata: { Order: '30' } }),
      makeTicket({ number: 21, metadata: { Order: '12' } }),
    ]
    expect(sortLaneTickets(lane).map((ticket) => ticket.number)).toEqual([20, 21, 19])
  })

  it('breaks a duplicate rank by the ticket number', () => {
    const lane = [
      makeTicket({ number: 19, metadata: { Order: '20' } }),
      makeTicket({ number: 21, metadata: { Order: '20' } }),
      makeTicket({ number: 20, metadata: { Order: '20' } }),
    ]
    expect(sortLaneTickets(lane).map((ticket) => ticket.number)).toEqual([21, 20, 19])
  })

  it('breaks a duplicate rank by the id when the numbers are the same', () => {
    const lane = [
      makeTicket({ number: 19, id: 'DASH-019', metadata: { Order: '20' } }),
      makeTicket({ number: 19, id: 'DASH-019', metadata: { Order: '20' } }),
    ]
    expect(sortLaneTickets(lane)).toHaveLength(2)
  })

  it('keeps the lanes of the board apart', () => {
    const tickets = [
      makeTicket({ number: 1, phase: 'backlog' }),
      makeTicket({ number: 2, phase: 'done' }),
      makeTicket({ number: 3, phase: 'to-do' }),
    ]
    expect(sortTicketsByLane(tickets).map((ticket) => ticket.phase)).toEqual([
      'backlog',
      'to-do',
      'done',
    ])
  })
})

describe('kanban-order: the two terminal lanes', () => {
  it('sorts the terminal lanes by the date the card entered them, newest first', () => {
    const older = makeTicket({
      number: 19,
      phase: 'done',
      phaseHistory: [{ phase: 'done', date: '2026-12-10 09:00:00' }],
    })
    const newer = makeTicket({
      number: 20,
      phase: 'done',
      phaseHistory: [{ phase: 'done', date: '2026-12-12 09:00:00' }],
    })
    expect(isTerminalPhase('done')).toBe(true)
    expect(isTerminalPhase('cancelled')).toBe(true)
    expect(isTerminalPhase('backlog')).toBe(false)
    expect(sortLaneTickets([older, newer]).map((ticket) => ticket.number)).toEqual([20, 19])
  })

  it('takes the newest row of the current phase', () => {
    const ticket = makeTicket({
      number: 19,
      phase: 'done',
      phaseHistory: [
        { phase: 'done', date: '2026-12-01 09:00:00' },
        { phase: 'in-progress', date: '2026-12-20 09:00:00' },
        { phase: 'done', date: '2026-12-15 09:00:00' },
      ],
    })
    expect(laneEntryTime(ticket)).toBe(Date.parse('2026-12-15T09:00:00Z'))
  })

  it('has no entry date without a row of its own phase', () => {
    const ticket = makeTicket({
      number: 19,
      phase: 'done',
      modifiedAt: '2026-12-05T08:30:00Z',
      phaseHistory: [{ phase: 'backlog', date: '2026-12-01 09:00:00' }],
    })
    expect(Number.isNaN(laneEntryTime(ticket))).toBe(true)
  })

  it('puts a card without an entry date at the end of the lane', () => {
    const withDate = makeTicket({
      number: 19,
      phase: 'done',
      phaseHistory: [{ phase: 'done', date: '2026-12-10 09:00:00' }],
    })
    const withoutDate = makeTicket({
      number: 20,
      phase: 'done',
      // The file was changed after the other card entered the lane: the date
      // of the last change is no fallback for the entry date.
      modifiedAt: '2026-12-20T08:30:00Z',
      phaseHistory: [{ phase: 'backlog', date: '2026-12-01 09:00:00' }],
    })
    expect(sortLaneTickets([withoutDate, withDate]).map((ticket) => ticket.number)).toEqual([19, 20])
  })

  it('orders the cards without an entry date by their ticket number', () => {
    const lower = makeTicket({
      number: 19,
      phase: 'done',
      modifiedAt: '2026-12-20T08:30:00Z',
      phaseHistory: [{ phase: 'backlog', date: '2026-12-01 09:00:00' }],
    })
    const higher = makeTicket({
      number: 20,
      phase: 'done',
      modifiedAt: '2026-12-21T08:30:00Z',
      phaseHistory: [{ phase: 'backlog', date: '2026-12-02 09:00:00' }],
    })
    expect(sortLaneTickets([lower, higher]).map((ticket) => ticket.number)).toEqual([20, 19])
  })

  it('ignores the rank in the terminal lanes', () => {
    const lane = [
      makeTicket({
        number: 19,
        phase: 'done',
        metadata: { Order: '900' },
        phaseHistory: [{ phase: 'done', date: '2026-12-10 09:00:00' }],
      }),
      makeTicket({
        number: 20,
        phase: 'done',
        metadata: { Order: '1' },
        phaseHistory: [{ phase: 'done', date: '2026-12-12 09:00:00' }],
      }),
    ]
    expect(sortLaneTickets(lane).map((ticket) => ticket.number)).toEqual([20, 19])
  })
})

describe('kanban-order: the phase history date', () => {
  it('reads the date of the board as UTC', () => {
    expect(parsePhaseDate('2026-12-13 09:03:35')).toBe(Date.UTC(2026, 11, 13, 9, 3, 35))
    expect(parsePhaseDate('2026-12-13T09:03:35')).toBe(Date.UTC(2026, 11, 13, 9, 3, 35))
  })

  it('reads a date with a marker as it is', () => {
    expect(parsePhaseDate('2026-12-13T09:03:35Z')).toBe(Date.UTC(2026, 11, 13, 9, 3, 35))
  })

  it('gives NaN for a date that cannot be read', () => {
    expect(Number.isNaN(parsePhaseDate('not a date'))).toBe(true)
    expect(Number.isNaN(parsePhaseDate(''))).toBe(true)
  })

  it('finds the newest entries of the phase history', () => {
    const ticket = makeTicket({
      number: 19,
      phaseHistory: [
        { phase: 'done', date: '2026-12-12 09:00:00' },
        { phase: 'in-progress', date: '2026-12-14 09:00:00' },
        { phase: 'backlog', date: '2026-12-10 09:00:00' },
      ],
    })
    expect(newestPhaseEntries(ticket, 2).map((entry) => entry.phase)).toEqual([
      'in-progress',
      'done',
    ])
  })
})

describe('kanban-order: the rank of a drop', () => {
  const lane = [
    makeTicket({ number: 21, metadata: { Order: '21' } }),
    makeTicket({ number: 20, metadata: { Order: '20' } }),
    makeTicket({ number: 19, metadata: { Order: '19' } }),
  ]

  it('gives the largest key plus one at the top of the lane', () => {
    const moved = makeTicket({ number: 22 })
    expect(orderForIndex(lane, moved, 0)).toBe(22)
  })

  it('gives the smallest key minus one at the bottom of the lane', () => {
    const moved = makeTicket({ number: 22 })
    expect(orderForIndex(lane, moved, lane.length)).toBe(18)
  })

  it('gives the middle between two keys between two cards', () => {
    const moved = makeTicket({ number: 22 })
    expect(orderForIndex(lane, moved, 1)).toBe(20.5)
  })

  it('measures the gap to the neighbours', () => {
    const moved = makeTicket({ number: 22 })
    expect(neighbourGap(lane, moved, 1, 20.5)).toBe(0.5)
    expect(neighbourGap(lane, moved, 1, 20.6)).toBeCloseTo(0.4, 10)
  })

  it('gives a new card the largest key of its lane plus one', () => {
    expect(nextLaneRank(lane, 22)).toBe(22)
    expect(nextLaneRank([], 22)).toBe(22)
  })
})

describe('kanban-order: the normalization of a lane', () => {
  it('rewrites the ranks of a lane as clean numbers and keeps the order', () => {
    const lane = [
      makeTicket({ number: 21, metadata: { Order: '20.9990234375' } }),
      makeTicket({ number: 20, metadata: { Order: '20.998046875' } }),
      makeTicket({ number: 19 }),
    ]
    const ranked = normalizeLaneOrder(lane)
    expect(ranked.map((entry) => entry.ticket.number)).toEqual([21, 20, 19])
    expect(ranked.map((entry) => entry.order)).toEqual([21, 20, 19])
    expect(ranked.every((entry) => Number.isInteger(entry.order))).toBe(true)
  })

  it('seeds the ranks from the ticket numbers for a reset', () => {
    const lane = [makeTicket({ number: 21 }), makeTicket({ number: 19 })]
    expect(seedLaneOrder(lane).map((entry) => entry.order)).toEqual([21, 19])
  })

  it('knows the threshold of the normalization', () => {
    expect(ORDER_GAP_THRESHOLD).toBe(0.001)
  })
})

describe('kanban-order: writing the rank into the metadata section', () => {
  const ticket = `# DASH-019 Dark Mode

## Description
Add a toggle.

## Metadata
- Priority: low
- Type: feature

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| backlog | 2026-04-20 18:24:00 | Self-drafted |
`

  it('creates the Order line and keeps the other metadata lines', () => {
    const written = setOrderInMetadata(ticket, 20.5)
    expect(written).toContain('- Priority: low')
    expect(written).toContain('- Type: feature')
    expect(written).toContain('- Order: 20.5')
    expect(written.indexOf('## Metadata')).toBeLessThan(written.indexOf('## Phase History'))
  })

  it('overwrites the Order line instead of adding a second one', () => {
    const written = setOrderInMetadata(setOrderInMetadata(ticket, 20.5), 21)
    expect(written.match(/- Order:/g)).toHaveLength(1)
    expect(written).toContain('- Order: 21')
    expect(written).not.toContain('- Order: 20.5')
  })

  it('creates the metadata section when the file has none', () => {
    const withoutMetadata = `# DASH-019 Dark Mode

## Description
Add a toggle.

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| backlog | 2026-04-20 18:24:00 | Self-drafted |
`
    const written = setOrderInMetadata(withoutMetadata, 20)
    expect(written).toContain('## Metadata')
    expect(written).toContain('- Order: 20')
    expect(written.indexOf('## Metadata')).toBeLessThan(written.indexOf('## Phase History'))
  })

  it('writes a number the user can read', () => {
    expect(formatOrder(20.5)).toBe('20.5')
    expect(formatOrder(21)).toBe('21')
    expect(formatOrder(20.9990234375)).toBe('20.9990234375')
  })
})
