import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useParams: () => ({ project: 'demo', id: 'demo-001' }),
}))

import TicketDetailPage from '../app/(app)/projects/[project]/ticket/[id]/page'
import { HorizonSelector } from '../components/kanban/HorizonSelector'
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

function stubFetch(): void {
  const request = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === '/api/kanban/horizons') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ horizons: [{ name: 'week', tickets: [] }] }),
      }
    }
    if (url.includes('/content')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ content: '---\ntitle: One\n---\n\n# One\n', hash: 'hash-1', path: ticket.filePath }),
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ ticket }),
    }
  })
  vi.stubGlobal('fetch', request)
}

function fontSizes(element: Element): string[] {
  return [...element.classList].filter((name) => name.startsWith('text-['))
}

function optionFontSizes(select: Element): string[] {
  return [...select.querySelectorAll('option')].map((option) => fontSizes(option).join(' '))
}

describe('the horizon dropdown wears the metrics of a pill', () => {
  beforeEach(() => {
    useBentoStore.setState({ tickets: { 'demo/DEMO-001': ticket } })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('gives the dropdown of the ticket page the metrics of the pills of its row', async () => {
    stubFetch()

    render(createElement(TicketDetailPage))

    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Horizon of the ticket' })

    expect(select.classList.contains('input-glass')).toBe(false)
    expect(select.classList.contains('rounded-full')).toBe(true)
    expect(select.classList.contains('px-3')).toBe(true)
    expect(select.classList.contains('py-1')).toBe(true)
    expect(fontSizes(select)).toEqual(['text-[12px]'])
    expect(select.getAttribute('style')).toContain('var(--tag-bg)')
  })

  it('gives every option of the ticket page the font size of its dropdown', async () => {
    stubFetch()

    render(createElement(TicketDetailPage))

    await screen.findByRole('heading', { level: 1, name: 'One' })

    const select = screen.getByRole('combobox', { name: 'Horizon of the ticket' })
    await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1))

    for (const size of optionFontSizes(select)) {
      expect(size).toBe('text-[12px]')
    }
  })

  it('gives the dropdown of the board the metrics of the horizon pill of a card', async () => {
    stubFetch()

    render(createElement(HorizonSelector, { value: '*', onChange: () => {} }))

    const select = screen.getByRole('combobox', { name: 'Horizon' })
    await waitFor(() =>
      expect([...select.querySelectorAll('option')].map((option) => option.value)).toContain('week')
    )

    expect(select.classList.contains('input-glass')).toBe(false)
    expect(select.classList.contains('rounded-full')).toBe(true)
    expect(select.classList.contains('px-2')).toBe(true)
    expect(select.classList.contains('py-0.5')).toBe(true)
    expect(fontSizes(select)).toEqual(['text-[10px]'])
    expect(select.getAttribute('style')).toContain('var(--tag-bg)')
  })

  it('gives every option of the board the font size of its dropdown', async () => {
    stubFetch()

    render(createElement(HorizonSelector, { value: '*', onChange: () => {} }))

    const select = screen.getByRole('combobox', { name: 'Horizon' })
    await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1))

    for (const size of optionFontSizes(select)) {
      expect(size).toBe('text-[10px]')
    }
  })
})
