import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useParams: () => ({ project: 'demo', id: 'demo-001' }),
}))

import TicketDetailPage from '../app/(app)/projects/[project]/ticket/[id]/page'
import { useBentoStore } from '../lib/store'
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

interface Write {
  url: string
  body: { content: string; expectedHash: string | null }
}

/**
 * The server of the ticket: the file of the ticket, the registry of the
 * horizons and the write of the file.
 */
function stubFetch(content: string): { request: ReturnType<typeof vi.fn>; writes: Write[] } {
  const writes: Write[] = []
  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'POST') {
      writes.push({ url, body: JSON.parse(String(init.body)) as Write['body'] })
      return {
        ok: true,
        status: 200,
        json: async () => ({ hash: 'hash-2', modifiedAt: '2026-11-29T00:00:00Z' }),
      }
    }
    if (url === CONTENT_ROUTE) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ content, hash: 'hash-1', path: ticket.filePath }),
      }
    }
    if (url === '/api/kanban/horizons') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          horizons: [
            { name: 'week', tickets: [] },
            { name: 'month', tickets: [] },
          ],
        }),
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ ticket }),
    }
  })
  vi.stubGlobal('fetch', request)
  return { request, writes }
}

describe('the horizon of a ticket', () => {
  beforeEach(() => {
    useBentoStore.setState({ tickets: { 'demo/DEMO-001': ticket } })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('lists the horizons of the workspace and puts the ticket into one', async () => {
    const { writes } = stubFetch('---\ntitle: One\n---\n\n# One\n')

    render(createElement(TicketDetailPage))

    // the file of the ticket is read before the horizon can be written
    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Horizon of the ticket' })
    await waitFor(() => expect(within(select).getByRole('option', { name: 'week' })).toBeTruthy())
    expect(within(select).getByRole('option', { name: 'month' })).toBeTruthy()
    expect(within(select).getByRole('option', { name: 'no horizon' })).toBeTruthy()

    fireEvent.change(select, { target: { value: 'week' } })

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.url).toBe(CONTENT_ROUTE)
    // the file is written with the hash of the read
    expect(writes[0]?.body.expectedHash).toBe('hash-1')
    // the frontmatter of the ticket carries the horizon
    expect(writes[0]?.body.content).toContain('horizon: week')
    expect(writes[0]?.body.content).toContain('title: One')
  })

  it('removes the key of the horizon when the horizon is cleared', async () => {
    const { writes } = stubFetch('---\ntitle: One\nhorizon: week\n---\n\n# One\n')

    render(createElement(TicketDetailPage))

    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Horizon of the ticket' })
    // the ticket belongs to the horizon of the file
    await waitFor(() => expect((select as HTMLSelectElement).value).toBe('week'))

    fireEvent.change(select, { target: { value: '' } })

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.url).toBe(CONTENT_ROUTE)
    expect(writes[0]?.body.expectedHash).toBe('hash-1')
    // the key is gone, the other keys stay
    expect(writes[0]?.body.content).not.toContain('horizon')
    expect(writes[0]?.body.content).toContain('title: One')
  })
})
