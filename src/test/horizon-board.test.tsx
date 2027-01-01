import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DndContext } from '@dnd-kit/core'

import { useBentoStore } from '../lib/store'
import { TicketCard } from '../components/kanban/TicketCard'
import { HorizonBoard } from '../components/kanban/HorizonBoard'
import { Board } from '../components/kanban/Board'
import { HorizonList } from '../components/projects/HorizonList'
import { ALL_HORIZONS } from '../components/kanban/HorizonSelector'
import { PHASES } from '../lib/phases'
import type { KanbanTicket } from '../lib/types'

function ticket(overrides: Partial<KanbanTicket> = {}): KanbanTicket {
  return {
    id: 'TEST-001',
    project: 'test',
    acronym: 'TEST',
    number: 1,
    title: 'A ticket of a board',
    description: '',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    priority: 'medium',
    metadata: {},
    phase: 'backlog',
    phaseHistory: [],
    attempts: [],
    filePath: '/test/TEST-001-test.md',
    modifiedAt: '2026-12-27T10:00:00Z',
    ...overrides,
  }
}

function renderCard(overrides: Partial<KanbanTicket> = {}) {
  return render(
    createElement(
      DndContext,
      null,
      createElement(TicketCard, { ticket: ticket(overrides) })
    )
  )
}

describe('the horizon of a card', () => {
  afterEach(() => {
    cleanup()
  })

  it('shows no pill on a ticket without a horizon', () => {
    renderCard()
    expect(screen.queryByTitle('week')).toBeNull()
  })

  it('shows the name of the horizon of the ticket', () => {
    renderCard({ horizon: 'week' })
    expect(screen.getByText('week')).toBeTruthy()
  })

  it('cuts a name of more than ten characters and ends with >', () => {
    renderCard({ horizon: 'a-very-long-horizon' })
    const pill = screen.getByText('a-very-lo>')
    expect(pill).toBeTruthy()
  })

  it('keeps the full name of the horizon in the tooltip of the pill', () => {
    renderCard({ horizon: 'a-very-long-horizon' })
    expect(screen.getByTitle('a-very-long-horizon')).toBeTruthy()
  })

  it('sits the pill on the top row of the card, on the line of the ticket id', () => {
    renderCard({ horizon: 'week' })
    const pill = screen.getByText('week')
    const id = screen.getByText('TEST-001')
    expect(pill.parentElement).toBe(id.parentElement?.parentElement)
  })
})

function stubFetch(options: {
  horizons: Array<{
    name: string
    tickets: Array<{
      id: string
      project: string
      phase: string
      title: string
      description?: string
      tasks?: Array<{ checked: boolean; text: string }>
    }>
  }>
  boards: Record<string, KanbanTicket[]>
}) {
  const request = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.startsWith('/api/kanban/horizons')) {
      return { ok: true, status: 200, json: async () => ({ horizons: options.horizons }) }
    }
    const project = new URL(url, 'http://localhost').searchParams.get('project') ?? ''
    return { ok: true, status: 200, json: async () => ({ tickets: options.boards[project] ?? [] }) }
  })
  vi.stubGlobal('fetch', request)
  return request
}

describe('the board of a horizon', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows the eight lanes with the tickets of every project', async () => {
    stubFetch({
      horizons: [
        {
          name: 'week',
          tickets: [
            { id: 'DEMO-001', project: 'demo', phase: 'backlog', title: 'One' },
            { id: 'OTHER-002', project: 'other', phase: 'in-progress', title: 'Two' },
          ],
        },
      ],
      boards: {
        demo: [ticket({ id: 'DEMO-001', project: 'demo', title: 'One', phase: 'backlog' })],
        other: [ticket({ id: 'OTHER-002', project: 'other', title: 'Two', phase: 'in-progress' })],
      },
    })

    const { container } = render(createElement(HorizonBoard, { name: 'week' }))

    await waitFor(() => expect(screen.getByText('DEMO-001')).toBeTruthy())
    expect(container.querySelectorAll('[data-lane]')).toHaveLength(PHASES.length)
    expect(screen.getByText('OTHER-002')).toBeTruthy()
  })

  it('names the project on the card of a ticket of another project', async () => {
    stubFetch({
      horizons: [
        {
          name: 'week',
          tickets: [{ id: 'OTHER-002', project: 'other', phase: 'in-progress', title: 'Two' }],
        },
      ],
      boards: {
        other: [ticket({ id: 'OTHER-002', project: 'other', title: 'Two', phase: 'in-progress' })],
      },
    })

    render(createElement(HorizonBoard, { name: 'week' }))

    await waitFor(() => expect(screen.getByText('OTHER-002')).toBeTruthy())
    expect(screen.getByText('other')).toBeTruthy()
  })

  it('opens the ticket when the card is clicked', async () => {
    stubFetch({
      horizons: [
        {
          name: 'week',
          tickets: [{ id: 'DEMO-001', project: 'demo', phase: 'backlog', title: 'One' }],
        },
      ],
      boards: {
        demo: [ticket({ id: 'DEMO-001', project: 'demo', title: 'One', phase: 'backlog' })],
      },
    })

    render(createElement(HorizonBoard, { name: 'week' }))

    const card = await screen.findByText('DEMO-001')
    const link = card.closest('a')
    expect(link?.getAttribute('href')).toBe('/projects/demo/ticket/DEMO-001')
  })

  it('shows the empty lanes of a horizon without tickets', async () => {
    stubFetch({
      horizons: [{ name: 'week', tickets: [] }],
      boards: {},
    })

    const { container } = render(createElement(HorizonBoard, { name: 'week' }))

    await waitFor(() => expect(container.querySelectorAll('[data-lane]')).toHaveLength(PHASES.length))
    expect(screen.queryByText('DEMO-001')).toBeNull()
  })

  it('shows the card of a member whose board holds no ticket', async () => {
    stubFetch({
      horizons: [
        {
          name: 'week',
          tickets: [
            {
              id: 'DEMO-001',
              project: 'demo',
              phase: 'backlog',
              title: 'One',
              description: 'The first ticket of the demo',
              tasks: [{ checked: false, text: 'Write the test' }],
            },
          ],
        },
      ],
      boards: { demo: [] },
    })

    render(createElement(HorizonBoard, { name: 'week' }))

    const card = await screen.findByText('DEMO-001')
    expect(card).toBeTruthy()
    expect(screen.getByText('One')).toBeTruthy()
    expect(screen.getByText('The first ticket of the demo')).toBeTruthy()
    expect(screen.getByText('0/1')).toBeTruthy()
  })
})

describe('a failed read of the horizons', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows the error of the read and not a missing horizon', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))
    )

    render(createElement(HorizonBoard, { name: 'week' }))

    await waitFor(() => expect(screen.getByText('The horizons could not be read.')).toBeTruthy())
    expect(screen.queryByText('The horizon does not exist.')).toBeNull()
  })

  it('shows a missing horizon when the registry holds no such horizon', async () => {
    stubFetch({ horizons: [{ name: 'month', tickets: [] }], boards: {} })

    render(createElement(HorizonBoard, { name: 'week' }))

    await waitFor(() => expect(screen.getByText('The horizon does not exist.')).toBeTruthy())
    expect(screen.queryByText('The horizons could not be read.')).toBeNull()
  })
})

describe('the selector of a horizon in a board', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useBentoStore.setState({ tickets: {} })
  })

  it('narrows the lanes to the tickets of the horizon, all shows every ticket', async () => {
    stubFetch({
      horizons: [{ name: 'week', tickets: [] }],
      boards: {
        demo: [
          ticket({ id: 'DEMO-001', project: 'demo', title: 'One', horizon: 'week' }),
          ticket({ id: 'DEMO-002', project: 'demo', title: 'Two' }),
        ],
      },
    })

    render(createElement(Board, { project: 'demo' }))

    await waitFor(() => expect(screen.getByText('DEMO-001')).toBeTruthy())
    expect(screen.getByText('DEMO-002')).toBeTruthy()

    const selector = screen.getByLabelText('Horizon') as HTMLSelectElement
    await waitFor(() =>
      expect([...selector.querySelectorAll('option')].map((option) => option.value)).toContain('week')
    )

    fireEvent.change(selector, { target: { value: 'week' } })

    await waitFor(() => expect(screen.queryByText('DEMO-002')).toBeNull())
    expect(screen.getByText('DEMO-001')).toBeTruthy()

    fireEvent.change(selector, { target: { value: ALL_HORIZONS } })
    await waitFor(() => expect(screen.getByText('DEMO-002')).toBeTruthy())
  })

  it('lists the horizons of the workspace next to all', async () => {
    stubFetch({
      horizons: [{ name: 'week', tickets: [] }],
      boards: { demo: [] },
    })

    render(createElement(Board, { project: 'demo' }))

    const selector = (await screen.findByLabelText('Horizon')) as HTMLSelectElement
    await waitFor(() => expect([...selector.querySelectorAll('option')].map((option) => option.value)).toContain('week'))
    const values = [...selector.querySelectorAll('option')].map((option) => option.value)
    expect(values).toEqual([ALL_HORIZONS, 'week'])
  })

  it('lets a horizon named all be chosen', async () => {
    stubFetch({
      horizons: [{ name: 'all', tickets: [] }],
      boards: {
        demo: [
          ticket({ id: 'DEMO-001', project: 'demo', title: 'One', horizon: 'all' }),
          ticket({ id: 'DEMO-002', project: 'demo', title: 'Two' }),
        ],
      },
    })

    render(createElement(Board, { project: 'demo' }))

    await waitFor(() => expect(screen.getByText('DEMO-001')).toBeTruthy())
    const selector = screen.getByLabelText('Horizon') as HTMLSelectElement
    await waitFor(() =>
      expect([...selector.querySelectorAll('option')].map((option) => option.value)).toContain('all')
    )

    expect(selector.querySelector('option[value="all"]')).toBeTruthy()
    expect(ALL_HORIZONS).not.toBe('all')

    fireEvent.change(selector, { target: { value: 'all' } })

    await waitFor(() => expect(screen.queryByText('DEMO-002')).toBeNull())
    expect(screen.getByText('DEMO-001')).toBeTruthy()
  })
})

describe('the list of the horizons', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('opens the board of a horizon when its name is clicked', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ horizons: [{ name: 'week', tickets: [] }] }),
      }))
    )

    render(createElement(HorizonList))
    const link = await screen.findByRole('link', { name: 'week' })
    expect(link.getAttribute('href')).toBe('/horizons/week')
  })
})
