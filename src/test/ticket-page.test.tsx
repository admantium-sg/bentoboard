import { createElement } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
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
  filePath: '/tmp/kanban/demo/backlog/DEMO-001-one.md',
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
})
