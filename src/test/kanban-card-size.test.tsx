import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DndContext } from '@dnd-kit/core'

import { useBentoStore } from '../lib/store'
import { TicketCard } from '../components/kanban/TicketCard'
import { CardSizeSelector } from '../components/kanban/CardSizeSelector'
import { creationDate, newestPhaseEntry } from '../lib/kanban-card'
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
    title: 'The compact card',
    description: 'A description that is long enough to be clamped by the card.',
    tasks: [
      { checked: true, text: 'The first task' },
      { checked: false, text: 'The second task' },
    ],
    acceptanceCriteria: [
      { checked: false, text: 'The first criterion' },
      { checked: true, text: 'The second criterion' },
    ],
    questions: ['Is the question answered?'],
    assumptions: [],
    priority: 'high',
    metadata: {},
    phase: 'in-progress',
    phaseHistory: [
      { phase: 'backlog', date: '2026-06-17 15:27:00' },
      { phase: 'to-do', date: '2026-07-01 09:00:00' },
      { phase: 'in-progress', date: '2026-08-12 11:30:00' },
    ],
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

describe('the size of a kanban card', () => {
  beforeEach(() => {
    useBentoStore.setState({ kanbanCardSize: 'compact' })
  })

  afterEach(() => {
    cleanup()
    useBentoStore.setState({ kanbanCardSize: 'compact' })
  })

  describe('the store', () => {
    it('starts with the compact card', () => {
      expect(useBentoStore.getState().kanbanCardSize).toBe('compact')
    })

    it('takes a new size', () => {
      useBentoStore.getState().setKanbanCardSize('ultra-slim')
      expect(useBentoStore.getState().kanbanCardSize).toBe('ultra-slim')
    })
  })

  describe('the compact card', () => {
    it('shows the id, the title and the description', () => {
      renderCard()

      expect(screen.getByText('TEST-001')).toBeTruthy()
      expect(screen.getByText('The compact card')).toBeTruthy()
      expect(screen.getByText(/A description that is long enough/)).toBeTruthy()
    })

    it('clamps the description to three lines', () => {
      const { container } = renderCard()
      const description = container.querySelector('p')
      expect(description?.className).toContain('line-clamp-3')
    })

    it('shows the task status without the task list', () => {
      renderCard()

      expect(screen.getByText('Tasks')).toBeTruthy()
      expect(screen.getByText('1/2')).toBeTruthy()
      expect(screen.queryByText('The first task')).toBeNull()
      expect(screen.queryByText('The second task')).toBeNull()
    })

    it('shows the newest phase entry only', () => {
      renderCard()

      expect(screen.getByText('Phase History')).toBeTruthy()
      expect(screen.getByText('in-progress')).toBeTruthy()
      expect(screen.getByText('2026-08-12 11:30:00')).toBeTruthy()
      expect(screen.queryByText('backlog')).toBeNull()
      expect(screen.queryByText('to-do')).toBeNull()
    })

    it('shows the priority and the creation date as pills', () => {
      renderCard()

      expect(screen.getByText('HIGH')).toBeTruthy()
      expect(screen.getByText('2026-06-17')).toBeTruthy()
    })

    it('hides the acceptance criteria and the questions', () => {
      renderCard()

      expect(screen.queryByText('Acceptance Criteria')).toBeNull()
      expect(screen.queryByText('The first criterion')).toBeNull()
      expect(screen.queryByText('Questions (1)')).toBeNull()
      expect(screen.queryByText('Is the question answered?')).toBeNull()
    })
  })

  describe('the ultra slim card', () => {
    beforeEach(() => {
      useBentoStore.setState({ kanbanCardSize: 'ultra-slim' })
    })

    it('shows the id, the title and the two pills', () => {
      renderCard()

      expect(screen.getByText('TEST-001')).toBeTruthy()
      expect(screen.getByText('The compact card')).toBeTruthy()
      expect(screen.getByText('HIGH')).toBeTruthy()
      expect(screen.getByText('2026-06-17')).toBeTruthy()
    })

    it('hides everything else', () => {
      renderCard()

      expect(screen.queryByText(/A description that is long enough/)).toBeNull()
      expect(screen.queryByText('Tasks')).toBeNull()
      expect(screen.queryByText('Phase History')).toBeNull()
      expect(screen.queryByText('Acceptance Criteria')).toBeNull()
      expect(screen.queryByText('Questions (1)')).toBeNull()
    })
  })

  describe('the full card', () => {
    beforeEach(() => {
      useBentoStore.setState({ kanbanCardSize: 'full' })
    })

    it('shows the task list, the criteria and the questions', () => {
      renderCard()

      expect(screen.getByText('The first task')).toBeTruthy()
      expect(screen.getByText('The second task')).toBeTruthy()
      expect(screen.getByText('Acceptance Criteria')).toBeTruthy()
      expect(screen.getByText('The first criterion')).toBeTruthy()
      expect(screen.getByText('Questions (1)')).toBeTruthy()
      expect(screen.getByText('Is the question answered?')).toBeTruthy()
    })

    it('shows the last three phase entries and the modified date', () => {
      const { container } = renderCard()

      expect(screen.getByText('backlog')).toBeTruthy()
      expect(screen.getByText('to-do')).toBeTruthy()
      expect(screen.getByText('in-progress')).toBeTruthy()
      expect(screen.queryByText('2026-06-17')).toBeNull()
      expect(container.textContent).toContain(new Date('2026-08-12T11:30:00Z').toLocaleDateString())
    })

    it('clamps the description to four lines', () => {
      const { container } = renderCard()
      const description = container.querySelector('p')
      expect(description?.className).toContain('line-clamp-4')
    })
  })

  describe('the control in the board header', () => {
    it('shows the name of the control and the active size', () => {
      render(createElement(CardSizeSelector))

      const button = screen.getByRole('button', { name: /Kanban Card Size/ })
      expect(button.textContent).toContain('Compact')
    })

    it('lists the three sizes', () => {
      render(createElement(CardSizeSelector))

      fireEvent.click(screen.getByRole('button', { name: /Kanban Card Size/ }))

      expect(screen.getByRole('option', { name: /Compact/ })).toBeTruthy()
      expect(screen.getByRole('option', { name: /Ultra slim/ })).toBeTruthy()
      expect(screen.getByRole('option', { name: /Full/ })).toBeTruthy()
    })

    it('switches the card to the ultra slim card', () => {
      render(
        createElement(
          DndContext,
          null,
          createElement(CardSizeSelector),
          createElement(TicketCard, { ticket: ticket() })
        )
      )

      expect(screen.getByText('Tasks')).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: /Kanban Card Size/ }))
      fireEvent.click(screen.getByRole('option', { name: /Ultra slim/ }))

      expect(useBentoStore.getState().kanbanCardSize).toBe('ultra-slim')
      expect(screen.queryByText('Tasks')).toBeNull()
    })

    it('switches the card to the full card', () => {
      render(
        createElement(
          DndContext,
          null,
          createElement(CardSizeSelector),
          createElement(TicketCard, { ticket: ticket() })
        )
      )

      expect(screen.queryByText('The first task')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: /Kanban Card Size/ }))
      fireEvent.click(screen.getByRole('option', { name: /Full/ }))

      expect(useBentoStore.getState().kanbanCardSize).toBe('full')
      expect(screen.getByText('The first task')).toBeTruthy()
    })
  })

  describe('the dates of a ticket', () => {
    it('finds the creation date by the date, not by the position', () => {
      const newestFirst = ticket({
        phaseHistory: [
          { phase: 'in-progress', date: '2026-08-12 11:30:00' },
          { phase: 'backlog', date: '2026-06-17 15:27:00' },
        ],
      })

      expect(creationDate(newestFirst)?.date).toBe('2026-06-17')
      expect(newestPhaseEntry(newestFirst)?.date).toBe('2026-08-12 11:30:00')
    })

    it('falls back to the modified date without a phase history', () => {
      const withoutHistory = ticket({ phaseHistory: [], modifiedAt: '2026-05-03T12:00:00Z' })
      expect(creationDate(withoutHistory)?.date).toBe('2026-05-03')
    })
  })
})
