import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { TicketCard } from '@/components/kanban/TicketCard'
import { useBentoStore } from '@/lib/store'
import type { KanbanTicket } from '@/lib/types'

const LONG_TITLE =
  'The title of the ticket is very long and runs over the edge of the card of the board, because nothing holds it back'
const LONG_TASK =
  'The text of the task is a sentence that runs over the edge of the card of the board, with a path in it: /home/work/development/notebook/bentoboard/projects/bentoboard/to-do/BENTO-122.md'
const LONG_QUESTION =
  'Is the ticket page of the project view also in scope? The answer is long enough to run over the edge of the card of the board.'
const LONG_NOTES =
  'PR #97 merged into main as 7f15635, the release v0.12.1 was cut, the branch is deleted and the session registry is released'

function ticket(overrides: Partial<KanbanTicket> = {}): KanbanTicket {
  return {
    id: 'BENTO-122',
    project: 'bentoboard',
    acronym: 'BENTO',
    number: 122,
    title: LONG_TITLE,
    description: 'The texts of the kanban card overflow the card.',
    tasks: [{ checked: false, text: LONG_TASK }],
    acceptanceCriteria: [{ checked: false, text: LONG_TASK }],
    questions: [LONG_QUESTION],
    assumptions: [],
    priority: 'medium',
    metadata: {},
    phase: 'in-progress',
    phaseHistory: [{ phase: 'in-progress', date: '2026-12-15 10:23:48', notes: LONG_NOTES }],
    attempts: [],
    filePath: '/tmp/BENTO-122.md',
    modifiedAt: '2026-12-15 10:23:48',
    ...overrides,
  }
}

afterEach(() => {
  cleanup()
  useBentoStore.setState({ kanbanCardSize: 'compact' })
})

describe('the card of the board: the texts stay inside the card', () => {
  it('clamps the title and keeps the full title in the tooltip', () => {
    render(<TicketCard ticket={ticket()} />)

    const title = screen.getByRole('heading', { level: 3 })
    expect(title.className).toContain('line-clamp-')
    expect(title.getAttribute('title')).toBe(LONG_TITLE)
  })

  it('clamps the tasks, the criteria and the questions and breaks a long word', () => {
    useBentoStore.setState({ kanbanCardSize: 'full' })
    render(<TicketCard ticket={ticket()} />)

    const texts = screen.getAllByTitle(LONG_TASK)
    expect(texts.length).toBeGreaterThan(0)
    for (const text of texts) {
      expect(text.className).toContain('min-w-0')
      expect(text.className).toContain('line-clamp-2')
      expect(text.className).toContain('break-words')
    }

    const question = screen.getByTitle(LONG_QUESTION)
    expect(question.className).toContain('min-w-0')
    expect(question.className).toContain('line-clamp-2')
  })

  it('truncates the notes of the phase history', () => {
    useBentoStore.setState({ kanbanCardSize: 'full' })
    render(<TicketCard ticket={ticket()} />)

    const notes = screen.getByTitle(LONG_NOTES)
    expect(notes.className).toContain('truncate')
    expect(notes.className).toContain('min-w-0')
  })

  it('gives the row of the card a minimum width of zero', () => {
    const { container } = render(<TicketCard ticket={ticket()} />)

    const row = container.querySelector('.glass-card > div.flex-1')
    expect(row?.className).toContain('min-w-0')
  })
})
