import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DndContext } from '@dnd-kit/core'

import { useBentoStore } from '../lib/store'
import { TicketCard } from '../components/kanban/TicketCard'
import type { KanbanTicket } from '../lib/types'

const navigation = vi.hoisted(() => ({ pathname: '/projects/test' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}))

function ticket(overrides: Partial<KanbanTicket> = {}): KanbanTicket {
  return {
    id: 'TEST-001',
    project: 'test',
    acronym: 'TEST',
    number: 1,
    title: 'The priority of a card',
    description: 'A description of the ticket.',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    priority: 'high',
    metadata: {},
    phase: 'in-progress',
    phaseHistory: [],
    attempts: [],
    filePath: '/test/TEST-001-test.md',
    modifiedAt: '2026-08-12T11:30:00Z',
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

/** The pill of the priority of the card. */
function pill(priority: string): HTMLElement {
  return screen.getByText(priority.toUpperCase())
}

describe('the priority of a kanban card', () => {
  beforeEach(() => {
    useBentoStore.setState({ kanbanCardSize: 'compact' })
  })

  afterEach(() => {
    cleanup()
  })

  it('names every priority in letters', () => {
    for (const priority of ['blocker', 'high', 'medium', 'low']) {
      const { unmount } = renderCard({ priority })
      expect(pill(priority)).toBeDefined()
      unmount()
    }
  })

  it('shows the pill of a ticket whose priority is medium', () => {
    renderCard({ priority: 'medium' })
    expect(pill('medium')).toBeDefined()
  })

  it('gives every priority a color of its own', () => {
    const colors: Record<string, string> = {
      blocker: 'var(--danger)',
      high: 'var(--warning)',
      medium: 'var(--tag-bg)',
      low: 'var(--tag-bg)',
    }

    for (const [priority, background] of Object.entries(colors)) {
      const { unmount } = renderCard({ priority })
      expect(pill(priority).style.background).toBe(background)
      unmount()
    }
  })

  it('never paints a low ticket with the warning color of a high one', () => {
    renderCard({ priority: 'low' })
    expect(pill('low').style.background).not.toBe('var(--warning)')
  })

  it('gives the pill the shape of the pills of the house style', () => {
    renderCard({ priority: 'high' })
    expect(pill('high').className).toContain('rounded-full')
  })
})
