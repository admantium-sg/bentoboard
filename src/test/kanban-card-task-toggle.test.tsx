import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DndContext } from '@dnd-kit/core'

import { TicketCard } from '@/components/kanban/TicketCard'
import { useBentoStore } from '@/lib/store'
import { parseTicketMarkdown } from '@/lib/parsers/ticketParser'
import { taskLineInFile, toggleTicketTask } from '@/lib/kanban-task-toggle'
import type { KanbanTicket, TicketTask } from '@/lib/types'

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/bentoboard',
  useRouter: () => ({ push: vi.fn() }),
}))

const PATH = 'projects/bentoboard/to-do/BENTO-146-kanban-card-checkboxes-are-toggles.md'

const CONTENT = [
  '---',
  'order: 146',
  'priority: medium',
  '---',
  '',
  '# BENTO-146 Kanban Card: Checkboxes Are Toggles',
  '',
  '## Description',
  'The card shows the tasks of the ticket.',
  '',
  '## Tasks',
  '- [ ] write the report',
  '- [x] read the report',
  '',
  '## Acceptance Criteria',
  '- [ ] the marker of a task is a control',
  '',
].join('\n')

function parse(content = CONTENT) {
  return parseTicketMarkdown(content, PATH, { phase: 'to-do', project: 'bentoboard' }).ticket!
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

interface Call {
  url: string
  method: string
  body: string | undefined
}

/** The mock of the fetch of the board: the read of the file and the write. */
function stubFetch(status = 200) {
  const calls: Call[] = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined })

    if (url !== '/api/kanban/ticket/bentoboard/BENTO-146/content') {
      throw new Error(`Unexpected fetch to ${url}`)
    }
    if (method === 'POST') {
      if (status === 409) {
        return jsonResponse(
          { error: 'Conflict detected', message: 'File has been modified since you started editing' },
          409
        )
      }
      return jsonResponse({ success: true, hash: 'new-hash' })
    }
    return jsonResponse({ content: CONTENT, hash: 'old-hash' })
  })
  vi.stubGlobal('fetch', fetchMock)

  return calls
}

/** The content that was written. */
function writtenContent(calls: Call[]): string {
  const write = calls.find((call) => call.method === 'POST')
  expect(write).toBeTruthy()
  return JSON.parse(write!.body!).content as string
}

afterEach(() => {
  cleanup()
  useBentoStore.setState({ kanbanCardSize: 'compact' })
  vi.unstubAllGlobals()
})

describe('the parser gives the line of a task', () => {
  it('is the line of the file, not the line of the body', () => {
    const ticket = parse()

    // The tasks sit in the lines 12 and 13 of the file.
    expect(ticket.tasks[0].line).toBe(12)
    expect(ticket.tasks[1].line).toBe(13)
  })
})

describe('the marker of a task on the card', () => {
  beforeEach(() => {
    useBentoStore.setState({ kanbanCardSize: 'full' })
  })

  function renderCard(onToggleTask?: (ticket: KanbanTicket, task: TicketTask) => void) {
    return render(
      <DndContext>
        <TicketCard ticket={parse()} onToggleTask={onToggleTask} />
      </DndContext>
    )
  }

  it('is a control with an accessible name and the state of the task', () => {
    renderCard(() => {})

    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(2)
    // The open task comes first on the card.
    expect(boxes[0].getAttribute('aria-checked')).toBe('false')
    expect(boxes[0].getAttribute('aria-label')).toBe('Mark the task as done')
    expect(boxes[1].getAttribute('aria-checked')).toBe('true')
    expect(boxes[1].getAttribute('aria-label')).toBe('Mark the task as open')
  })

  it('reports the click with the task it belongs to', () => {
    const onToggleTask = vi.fn()
    renderCard(onToggleTask)

    fireEvent.click(screen.getAllByRole('checkbox')[0])

    expect(onToggleTask).toHaveBeenCalledTimes(1)
    expect(onToggleTask.mock.calls[0][1]).toMatchObject({ text: 'write the report', checked: false })
  })

  it('works with the keyboard', () => {
    const onToggleTask = vi.fn()
    renderCard(onToggleTask)

    fireEvent.keyDown(screen.getAllByRole('checkbox')[0], { key: ' ' })

    expect(onToggleTask).toHaveBeenCalledTimes(1)
  })

  it('does not open the ticket — the click is stopped before the link', () => {
    const onToggleTask = vi.fn()
    renderCard(onToggleTask)

    // `fireEvent` returns false when the default of the event was prevented:
    // the link of the card does not follow the click.
    expect(fireEvent.click(screen.getAllByRole('checkbox')[0])).toBe(false)
  })
})

describe('the toggle of a task', () => {
  it('writes the flipped line and leaves every other byte of the file alone', async () => {
    const calls = stubFetch()

    const result = await toggleTicketTask('bentoboard', 'BENTO-146', parse().tasks[0])

    expect(result.ok).toBe(true)
    const written = writtenContent(calls)
    const before = CONTENT.split('\n')
    const after = written.split('\n')
    expect(after).toHaveLength(before.length)
    const changed = before.map((line, index) => (line === after[index] ? null : index)).filter((i) => i !== null)
    expect(changed).toEqual([11])
    expect(after[11]).toBe('- [x] write the report')
    expect(JSON.parse(calls.find((call) => call.method === 'POST')!.body!).expectedHash).toBe('old-hash')
  })

  it('shows the conflict of a file that changed in the meantime', async () => {
    stubFetch(409)

    const result = await toggleTicketTask('bentoboard', 'BENTO-146', parse().tasks[0])

    expect(result.ok).toBe(false)
    expect(result.conflict).toBe(true)
    expect(result.error).toBe('File has been modified since you started editing')
  })

  it('finds the line of a task whose line of the model is stale', () => {
    const ticket = parse()

    // The file changed since the board was read: a task was added above, so
    // the task of the model moved down.
    const moved = CONTENT.replace('- [ ] write the report', '- [ ] another task\n- [ ] write the report')
    const line = taskLineInFile(moved, { ...ticket.tasks[0], line: 12 })

    expect(line).toBe(13)
  })

  it('gives up when the file does not hold the task any more', () => {
    const ticket = parse()

    expect(taskLineInFile(CONTENT.replace('- [ ] write the report', '- write the report'), ticket.tasks[0])).toBeNull()
  })
})
