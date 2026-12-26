import { createElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

describe('ticket detail page', () => {
  beforeEach(() => {
    useBentoStore.setState({ tickets: {} })
  })

  it('loads a lowercase ticket URL with the uppercase id used by the server', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ticket,
        content: '# DEMO-001 One\n',
        hash: 'abc',
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    render(createElement(TicketDetailPage))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/kanban/ticket/demo/DEMO-001', expect.anything())
    })
    await waitFor(() => {
      expect(screen.queryByText('Loading ticket...')).toBeNull()
    })
    vi.unstubAllGlobals()
  })

  it('retries a conflicting save with the hash returned by the server', async () => {
    const posts: Array<{ expectedHash?: string }> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { expectedHash?: string }
        posts.push(body)
        if (posts.length === 1) {
          return { ok: false, status: 409, json: async () => ({ message: 'File changed', currentHash: 'new-hash' }) }
        }
        return { ok: true, status: 200, json: async () => ({ hash: 'saved', modifiedAt: '2026-11-29T00:00:00Z' }) }
      }
      if (url.endsWith('/content')) {
        return { ok: true, status: 200, json: async () => ({ content: '# DEMO-001 One\n', hash: 'abc' }) }
      }
      return { ok: true, status: 200, json: async () => ({ ticket }) }
    })
    vi.stubGlobal('fetch', fetchMock)
    useBentoStore.setState({ tickets: { 'demo/DEMO-001': ticket } })

    render(createElement(TicketDetailPage))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    // The page carries a second textbox — the name of a new horizon — so the
    // editor is asked for by its name.
    fireEvent.change(screen.getByRole('textbox', { name: 'The markdown of the ticket' }), {
      target: { value: '# Edited' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(posts[1]?.expectedHash).toBe('new-hash'))
    vi.unstubAllGlobals()
  })
})
