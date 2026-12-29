import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useParams: () => ({ project: 'demo', id: 'demo-001' }),
}))

import TicketDetailPage from '../app/(app)/projects/[project]/ticket/[id]/page'
import { useBentoStore } from '../lib/store'
import { PHASES } from '../lib/phases'
import { PHASE_CONFIG } from '../lib/kanban-phase-config'
import type { KanbanTicket } from '../lib/types'

const ticket: KanbanTicket = {
  id: 'DEMO-001',
  project: 'demo',
  acronym: 'DEM',
  number: 1,
  title: 'One',
  description: '',
  tasks: [],
  acceptanceCriteria: [],
  questions: [],
  assumptions: [],
  metadata: {},
  phase: 'backlog',
  phaseHistory: [],
  attempts: [],
  filePath: '/tmp/projects/demo/backlog/DEMO-001-one.md',
  modifiedAt: '2026-11-28T00:00:00Z',
}

const CONTENT_ROUTE = '/api/kanban/ticket/demo/DEMO-001/content'
const PHASE_ROUTE = '/api/kanban/ticket/demo/DEMO-001/phase'

interface Move {
  url: string
  body: { phase: string }
}

function stubFetch(refused: boolean): { moves: Move[] } {
  const moves: Move[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'POST') {
      moves.push({ url, body: JSON.parse(String(init.body)) as Move['body'] })
      if (url === PHASE_ROUTE && refused) {
        return {
          ok: false,
          status: 409,
          json: async () => ({
            error: 'Conflict detected',
            message: 'The ticket has uncommitted changes',
          }),
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, id: 'DEMO-001', fromPhase: 'backlog', toPhase: 'in-progress' }),
      }
    }
    if (url === CONTENT_ROUTE) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ content: '# One\n', hash: 'hash-1', path: ticket.filePath }),
      }
    }
    if (url === '/api/kanban/horizons') {
      return { ok: true, status: 200, json: async () => ({ horizons: [] }) }
    }
    return { ok: true, status: 200, json: async () => ({ ticket }) }
  }))
  return { moves }
}

describe('the phase of a ticket in the card view', () => {
  beforeEach(() => {
    useBentoStore.setState({ tickets: { 'demo/DEMO-001': ticket } })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('lists the lanes of the board and preselects the phase of the ticket', async () => {
    stubFetch(false)

    render(createElement(TicketDetailPage))

    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Phase of the ticket' }) as HTMLSelectElement
    const options = within(select).getAllByRole('option')

    expect(options.map((option) => option.textContent)).toEqual(
      PHASES.map((phase) => PHASE_CONFIG[phase].label)
    )
    expect(select.value).toBe('backlog')
  })

  it('moves the ticket through the route of the board', async () => {
    const { moves } = stubFetch(false)

    render(createElement(TicketDetailPage))

    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Phase of the ticket' }) as HTMLSelectElement

    fireEvent.change(select, { target: { value: 'in-progress' } })

    await waitFor(() => expect(moves).toHaveLength(1))
    expect(moves[0]?.url).toBe(PHASE_ROUTE)
    expect(moves[0]?.body.phase).toBe('in-progress')
    await waitFor(() => expect(select.value).toBe('in-progress'))
    expect(useBentoStore.getState().tickets['demo/DEMO-001']?.phaseHistory[0]).toEqual({
      phase: 'in-progress',
      date: expect.any(String),
      notes: 'moved from backlog to in-progress',
    })
  })

  it('keeps the dropdown closed while the editor holds a draft', async () => {
    stubFetch(false)

    render(createElement(TicketDetailPage))

    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Phase of the ticket' }) as HTMLSelectElement

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    await waitFor(() => expect(select.disabled).toBe(true))
  })

  it('shows a refused move and keeps the phase of the ticket', async () => {
    const { moves } = stubFetch(true)

    render(createElement(TicketDetailPage))

    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Phase of the ticket' }) as HTMLSelectElement

    fireEvent.change(select, { target: { value: 'in-progress' } })

    expect(await screen.findByText('The ticket has uncommitted changes')).toBeTruthy()
    expect(moves).toHaveLength(1)
    expect(select.value).toBe('backlog')
  })
})
