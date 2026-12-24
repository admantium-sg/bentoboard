import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { TicketCard } from '@/components/kanban/TicketCard'
import { useBentoStore } from '@/lib/store'
import { parseTicketMarkdown } from '@/lib/parsers/ticketParser'
import { toggleTaskLine } from '@/lib/task-list'

const FINDING = '**The parser gives the old review section a case of its own.** The findings are not the tasks of the ticket.'
const PATH = 'projects/bentoboard/to-do/BENTO-145-legacy-finding.md'

const CONTENT = `# BENTO-145 Bug: A Legacy Finding Is Counted Twice

## Description
The app counts a finding of a legacy ticket twice.

## Tasks
- [ ] ${FINDING}

## Tasks from code review
- [ ] ${FINDING}

## Acceptance Criteria
- [x] The task bar of the card counts a finding once
`

function parse(content: string) {
  return parseTicketMarkdown(content, PATH, { phase: 'to-do', project: 'bentoboard' })
}

afterEach(() => {
  cleanup()
  useBentoStore.setState({ kanbanCardSize: 'compact' })
})

describe('the bug tasks of a ticket', () => {
  it('are read from the `## Tasks` section', () => {
    const parsed = parse(CONTENT)

    expect(parsed.ticket?.tasks).toHaveLength(1)
    expect(parsed.ticket?.tasks[0].checked).toBe(false)
    expect(parsed.ticket?.tasks[0].text).toBe(FINDING)
  })

  it('are not read twice — the obsolete section is not a section of the ticket', () => {
    const parsed = parse(CONTENT)

    expect(parsed.ticket?.tasks.filter((task) => task.text === FINDING)).toHaveLength(1)
  })

  it('ignore a plain list item — a finding is a checkbox task', () => {
    const content = CONTENT.replace(`- [ ] ${FINDING}`, '- Bug - the parser drops a plain list item')

    const parsed = parse(content)

    expect(parsed.ticket?.tasks).toHaveLength(0)
  })

  it('survive the round trip — the file keeps its bytes and the task is done', () => {
    const line = CONTENT.split('\n').findIndex((entry) => entry.startsWith('- [ ]')) + 1
    const toggled = toggleTaskLine(CONTENT, line)

    expect(toggled).not.toBeNull()
    expect(toggled!.split('\n').filter((entry) => entry === `- [x] ${FINDING}`)).toHaveLength(1)
    expect(toggled!.split('\n').filter((entry) => entry === `- [ ] ${FINDING}`)).toHaveLength(1)
    expect(toggled!.split('\n').filter((entry) => entry.startsWith('- [ ] '))).toHaveLength(1)

    const parsed = parse(toggled!)

    expect(parsed.ticket?.tasks).toHaveLength(1)
    expect(parsed.ticket?.tasks[0].checked).toBe(true)
    expect(parsed.ticket?.tasks[0].text).toBe(FINDING)
  })
})

describe('the task bar of the card', () => {
  it('counts a finding once', () => {
    useBentoStore.setState({ kanbanCardSize: 'full' })

    render(<TicketCard ticket={parse(CONTENT).ticket!} />)

    expect(screen.getByText('0/1')).toBeTruthy()
    expect(screen.getAllByTitle(FINDING)).toHaveLength(1)
  })
})
