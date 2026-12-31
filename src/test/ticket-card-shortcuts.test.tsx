import { createElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useParams: () => ({ project: 'demo', id: 'demo-001' }),
}))

import TicketDetailPage from '../app/(app)/projects/[project]/ticket/[id]/page'
import { useBentoStore } from '../lib/store'
import type { KanbanTicket } from '../lib/types'

const CONTENT_URL = '/api/kanban/ticket/demo/DEMO-001/content'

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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function fetchMock() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === CONTENT_URL && init?.method === 'POST') {
      return jsonResponse({ hash: 'def', modifiedAt: '2026-12-30T00:00:00Z' })
    }
    if (url === CONTENT_URL) return jsonResponse({ content: '# DEMO-001 One\n', hash: 'abc' })
    if (url.startsWith('/api/kanban/horizons')) return jsonResponse({ horizons: [] })
    if (url.startsWith('/api/kanban/ticket/demo/DEMO-001')) return jsonResponse({ ticket })
    throw new Error(`Unexpected fetch to ${url}`)
  })
}

function gatedFetchMock() {
  const gate = { release: () => {} }
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === CONTENT_URL && init?.method === 'POST') {
      await new Promise<void>((resolve) => {
        gate.release = resolve
      })
      return jsonResponse({ hash: 'def', modifiedAt: '2026-12-30T00:00:00Z' })
    }
    if (url === CONTENT_URL) return jsonResponse({ content: '# DEMO-001 One\n', hash: 'abc' })
    if (url.startsWith('/api/kanban/horizons')) return jsonResponse({ horizons: [] })
    if (url.startsWith('/api/kanban/ticket/demo/DEMO-001')) return jsonResponse({ ticket })
    throw new Error(`Unexpected fetch to ${url}`)
  })
  return { fetch, gate }
}

async function renderPage() {
  render(createElement(TicketDetailPage))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy())
}

async function findEditor(): Promise<HTMLTextAreaElement> {
  return (await screen.findByRole('textbox', { name: 'The markdown of the ticket' }, { timeout: 5000 })) as HTMLTextAreaElement
}

describe('the shortcuts of the card view of a ticket', () => {
  beforeEach(() => {
    useBentoStore.setState({ tickets: { 'demo/DEMO-001': ticket } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens the editor with the e key', async () => {
    vi.stubGlobal('fetch', fetchMock())
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })

    const editor = await findEditor()
    expect(editor.value).toBe('# DEMO-001 One\n')
  })

  it('does nothing with the e key while a text field of the view has the focus', async () => {
    vi.stubGlobal('fetch', fetchMock())
    await renderPage()

    const input = screen.getByLabelText('Name of a new horizon')
    fireEvent.keyDown(input, { key: 'e' })

    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBeNull()
  })

  it('does nothing with Alt+Enter while a text field of the view has the focus', async () => {
    const fetch = fetchMock()
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    await findEditor()

    fireEvent.keyDown(screen.getByLabelText('Name of a new horizon'), { key: 'Enter', altKey: true })

    expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(false)
    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBeTruthy()
  })

  it('does nothing with Escape while a select of the view has the focus', async () => {
    vi.stubGlobal('fetch', fetchMock())
    const confirm = vi.spyOn(window, 'confirm')
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()

    fireEvent.keyDown(screen.getByLabelText('Horizon of the ticket'), { key: 'Escape' })

    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBe(editor)
    expect(confirm).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('asks no question and closes nothing with Escape while a text field of the view has the focus and the text changed', async () => {
    vi.stubGlobal('fetch', fetchMock())
    const confirm = vi.spyOn(window, 'confirm')
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()
    fireEvent.change(editor, { target: { value: '# Edited' } })

    fireEvent.keyDown(screen.getByLabelText('Name of a new horizon'), { key: 'Escape' })

    expect(confirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBe(editor)
    confirm.mockRestore()
  })

  it('does nothing with Alt+Enter while a select of the view has the focus', async () => {
    const fetch = fetchMock()
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()
    fireEvent.change(editor, { target: { value: '# Edited' } })

    fireEvent.keyDown(screen.getByLabelText('Horizon of the ticket'), { key: 'Enter', altKey: true })

    expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(false)
    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBe(editor)
  })

  it('does not save a ticket that did not change', async () => {
    const fetch = fetchMock()
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()

    fireEvent.keyDown(editor, { key: 'Enter', altKey: true })

    expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(false)
  })

  it('does not close the editor with Escape while a save runs', async () => {
    const { fetch, gate } = gatedFetchMock()
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()
    fireEvent.change(editor, { target: { value: '# Edited' } })
    fireEvent.keyDown(editor, { key: 'Enter', altKey: true })

    await waitFor(() =>
      expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(true)
    )

    fireEvent.keyDown(editor, { key: 'Escape' })

    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBe(editor)

    gate.release()
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBeNull())
  })

  it('focuses the editor when it opens', async () => {
    vi.stubGlobal('fetch', fetchMock())
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()

    await waitFor(() => expect(document.activeElement).toBe(editor))
  })

  it('closes the editor with Escape with the cursor in the editor', async () => {
    vi.stubGlobal('fetch', fetchMock())
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()

    fireEvent.keyDown(editor, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBeNull())
  })

  it('saves the ticket with Alt+Enter through the route of the content', async () => {
    const fetch = fetchMock()
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()
    fireEvent.change(editor, { target: { value: '# Edited' } })

    fireEvent.keyDown(editor, { key: 'Enter', altKey: true })

    await waitFor(() =>
      expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(true)
    )
    const post = fetch.mock.calls.find((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')
    const body = JSON.parse(String((post![1] as RequestInit).body))
    expect(body.content).toBe('# Edited')
  })

  it('closes the editor with Escape and asks before it throws unsaved text away', async () => {
    vi.stubGlobal('fetch', fetchMock())
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const editor = await findEditor()
    fireEvent.change(editor, { target: { value: '# Edited' } })

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?')
    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBe(editor)

    confirm.mockReturnValue(true)
    fireEvent.keyDown(document.body, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBeNull())
    confirm.mockRestore()
  })

  it('closes an unchanged ticket with Escape without a question', async () => {
    vi.stubGlobal('fetch', fetchMock())
    const confirm = vi.spyOn(window, 'confirm')
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    await findEditor()

    fireEvent.keyDown(document.body, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBeNull())
    expect(confirm).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('does nothing with Escape while no editor is open', async () => {
    vi.stubGlobal('fetch', fetchMock())
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(screen.queryByRole('textbox', { name: 'The markdown of the ticket' })).toBeNull()
  })

  it('shows the shortcut next to the label of the buttons', async () => {
    vi.stubGlobal('fetch', fetchMock())
    await renderPage()

    const edit = screen.getByRole('button', { name: 'Edit' })
    expect(edit.querySelector('kbd')?.textContent).toBe('E')

    fireEvent.keyDown(document.body, { key: 'e' })
    const save = await screen.findByRole('button', { name: 'Save' }, { timeout: 5000 })
    expect(save.querySelector('kbd')?.textContent).toBe('Alt+Enter')
  })
})
