import { createElement } from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DndContext } from '@dnd-kit/core'

import { useBentoStore } from '../lib/store'
import { TicketCard } from '../components/kanban/TicketCard'
import { cardTaskOrder, cardCriteriaOrder } from '../lib/kanban-card'
import { parseTicketMarkdown } from '../lib/parsers/ticketParser'
import type { KanbanTicket } from '../lib/types'

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/test',
  useRouter: () => ({ push: vi.fn() }),
}))

function ticket(overrides: Partial<KanbanTicket> = {}): KanbanTicket {
  return {
    id: 'TEST-001',
    project: 'test',
    acronym: 'TEST',
    number: 1,
    title: 'The card of a running ticket',
    description: 'A description.',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    priority: 'medium',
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

/** The order of the names that are visible on the card. */
function visibleOrder(container: HTMLElement, names: string[]): string[] {
  const spans = Array.from(container.querySelectorAll('span'))
  return spans
    .map((span) => span.textContent ?? '')
    .filter((text) => names.includes(text))
}

describe('the order of the tasks on a kanban card', () => {
  beforeEach(() => {
    useBentoStore.setState({ kanbanCardSize: 'full' })
  })

  afterEach(() => {
    cleanup()
    useBentoStore.setState({ kanbanCardSize: 'compact' })
  })

  describe('the helper', () => {
    it('puts the open tasks first', () => {
      const tasks = [
        { checked: true, text: 'finished one' },
        { checked: false, text: 'open one' },
        { checked: true, text: 'finished two' },
        { checked: false, text: 'open two' },
      ]

      expect(cardTaskOrder(tasks).map((task) => task.text)).toEqual([
        'open one',
        'open two',
        'finished one',
        'finished two',
      ])
    })

    it('keeps the order of the file inside each group', () => {
      const tasks = [
        { checked: false, text: 'open one' },
        { checked: true, text: 'finished one' },
        { checked: false, text: 'open two' },
      ]

      expect(cardTaskOrder(tasks).map((task) => task.text)).toEqual([
        'open one',
        'open two',
        'finished one',
      ])
    })

    it('does not change the array of the file', () => {
      const tasks = [
        { checked: true, text: 'finished one' },
        { checked: false, text: 'open one' },
      ]

      cardTaskOrder(tasks)

      expect(tasks.map((task) => task.text)).toEqual(['finished one', 'open one'])
    })

    it('shows the finished tasks of a ticket that is done', () => {
      const tasks = [
        { checked: true, text: 'finished one' },
        { checked: true, text: 'finished two' },
      ]

      expect(cardTaskOrder(tasks).map((task) => task.text)).toEqual([
        'finished one',
        'finished two',
      ])
    })

    it('puts the open criteria first', () => {
      const criteria = [
        { checked: true, text: 'criterion done' },
        { checked: false, text: 'criterion open' },
      ]

      expect(cardCriteriaOrder(criteria).map((criterion) => criterion.text)).toEqual([
        'criterion open',
        'criterion done',
      ])
    })
  })

  describe('the card', () => {
    it('shows the open tasks above the finished ones', () => {
      const { container } = renderCard({
        tasks: [
          { checked: true, text: 'finished one' },
          { checked: true, text: 'finished two' },
          { checked: true, text: 'finished three' },
          { checked: false, text: 'open one' },
          { checked: false, text: 'open two' },
        ],
      })

      expect(
        visibleOrder(container, ['finished one', 'finished two', 'finished three', 'open one', 'open two'])
      ).toEqual(['open one', 'open two', 'finished one', 'finished two', 'finished three'])
    })

    it('shows five of the tasks — the open ones', () => {
      const { container } = renderCard({
        tasks: [
          { checked: true, text: 'finished one' },
          { checked: true, text: 'finished two' },
          { checked: true, text: 'finished three' },
          { checked: true, text: 'finished four' },
          { checked: true, text: 'finished five' },
          { checked: true, text: 'finished six' },
          { checked: false, text: 'open one' },
          { checked: false, text: 'open two' },
        ],
      })

      expect(
        visibleOrder(container, [
          'finished one',
          'finished two',
          'finished three',
          'finished four',
          'finished five',
          'finished six',
          'open one',
          'open two',
        ]).length
      ).toBe(5)
      expect(visibleOrder(container, ['open one', 'open two'])).toEqual(['open one', 'open two'])
    })

    it('shows the finished tasks of a ticket that is done', () => {
      const { container } = renderCard({
        tasks: [
          { checked: true, text: 'finished one' },
          { checked: true, text: 'finished two' },
        ],
      })

      expect(visibleOrder(container, ['finished one', 'finished two'])).toEqual([
        'finished one',
        'finished two',
      ])
    })

    it('keeps the count and the progress bar', () => {
      const { container } = renderCard({
        tasks: [
          { checked: true, text: 'finished one' },
          { checked: true, text: 'finished two' },
          { checked: true, text: 'finished three' },
          { checked: false, text: 'open one' },
          { checked: false, text: 'open two' },
        ],
      })

      expect(containsText(container, '3/5')).toBe(true)
    })

    it('shows the open criteria above the finished ones', () => {
      const { container } = renderCard({
        acceptanceCriteria: [
          { checked: true, text: 'criterion done' },
          { checked: false, text: 'criterion open' },
        ],
      })

      expect(visibleOrder(container, ['criterion done', 'criterion open'])).toEqual([
        'criterion open',
        'criterion done',
      ])
    })
  })

  describe('the file of the ticket', () => {
    it('keeps the order of the tasks', () => {
      const markdown = `# TEST-001 The ticket

## Tasks
- [x] finished one
- [ ] open one
- [ ] open two

## Acceptance Criteria
- [x] criterion done
- [ ] criterion open
`

      const parsed = parseTicketMarkdown(markdown, '/test/TEST-001-test.md')

      expect(parsed.ticket?.tasks.map((task) => task.text)).toEqual([
        'finished one',
        'open one',
        'open two',
      ])
      expect(parsed.ticket?.acceptanceCriteria.map((criterion) => criterion.text)).toEqual([
        'criterion done',
        'criterion open',
      ])
    })
  })
})

function containsText(container: HTMLElement, text: string): boolean {
  return (container.textContent ?? '').includes(text)
}
