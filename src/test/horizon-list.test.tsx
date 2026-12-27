import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { HorizonList } from '../components/projects/HorizonList'
import { PHASES } from '../lib/phases'

interface HorizonFixture {
  name: string
  tickets: Array<{ id: string; project: string; phase: string; title: string }>
}

const HORIZONS: HorizonFixture[] = [
  {
    name: 'week',
    tickets: [{ id: 'DEMO-001', project: 'demo', phase: 'backlog', title: 'One' }],
  },
  {
    name: 'sprint',
    tickets: [],
  },
]

interface Write {
  url: string
  body: Record<string, unknown>
}

/**
 * The registry of the horizons answers every read and every write.
 *
 * The writes are collected, so a test can look at the body that was sent.
 */
function stubFetch(): { request: ReturnType<typeof vi.fn>; writes: Write[] } {
  const writes: Write[] = []
  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'POST') {
      writes.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> })
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ horizons: HORIZONS }),
    }
  })
  vi.stubGlobal('fetch', request)
  return { request, writes }
}

/** The row of a horizon: the card that carries the name and the buttons. */
function rowOf(name: string): HTMLElement {
  const button = screen.getByRole('button', { name: `Rename ${name}` })
  const row = button.closest('.glass-card')
  expect(row).not.toBeNull()
  return row as HTMLElement
}

/** The dialog that is open. */
function openDialog(): HTMLElement {
  return screen.getByRole('dialog')
}

describe('the list of the horizons', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows a horizon with its name and its tickets', async () => {
    stubFetch()

    render(createElement(HorizonList))

    await waitFor(() => expect(screen.getByText('week')).toBeTruthy())

    const row = rowOf('week')
    expect(within(row).getByText('week')).toBeTruthy()

    const link = within(row).getByRole('link', { name: /DEMO-001/ })
    expect(link.getAttribute('href')).toBe('/projects/demo/ticket/DEMO-001')
    expect(link.textContent).toContain('One')
  })

  it('has a drag handle on every row', async () => {
    stubFetch()

    render(createElement(HorizonList))

    expect(await screen.findByLabelText('Move week')).toBeTruthy()
    expect(screen.getByLabelText('Move sprint')).toBeTruthy()
  })

  it('shows the empty lanes of a horizon without tickets', async () => {
    stubFetch()

    render(createElement(HorizonList))

    await waitFor(() => expect(screen.getByText('sprint')).toBeTruthy())

    const row = rowOf('sprint')
    // every lane of the board is there, none of them holds a ticket
    for (const phase of PHASES) {
      expect(within(row).getByText(phase)).toBeTruthy()
    }
    expect(within(row).getAllByText('—')).toHaveLength(PHASES.length)

    // the lane of the ticket of the other horizon is not empty
    const filled = rowOf('week')
    expect(within(filled).getAllByText('—')).toHaveLength(PHASES.length - 1)
  })
})

describe('the dialog of a new horizon', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('creates a horizon with its name', async () => {
    const { writes } = stubFetch()

    render(createElement(HorizonList))

    fireEvent.click(await screen.findByRole('button', { name: 'New Horizon' }))

    const dialog = openDialog()
    expect(within(dialog).getByText('New Horizon')).toBeTruthy()

    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), {
      target: { value: 'week' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Horizon' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.url).toBe('/api/kanban/horizons')
    expect(writes[0]?.body).toEqual({ action: 'create', name: 'week' })
  })
})

describe('the dialog of a renamed horizon', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renames the horizon of the row', async () => {
    const { writes } = stubFetch()

    render(createElement(HorizonList))

    fireEvent.click(await screen.findByRole('button', { name: 'Rename week' }))

    const dialog = openDialog()
    expect(within(dialog).getByText('Rename Horizon')).toBeTruthy()

    fireEvent.change(within(dialog).getByRole('textbox', { name: 'New name' }), {
      target: { value: 'sprint' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rename' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.url).toBe('/api/kanban/horizons')
    expect(writes[0]?.body).toEqual({ action: 'rename', name: 'week', newName: 'sprint' })
  })
})

describe('the dialog of a removed horizon', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('asks for the confirmation and removes the horizon', async () => {
    const { writes } = stubFetch()

    render(createElement(HorizonList))

    fireEvent.click(await screen.findByRole('button', { name: 'Remove week' }))

    const dialog = openDialog()
    expect(within(dialog).getByText('Remove Horizon')).toBeTruthy()
    // the confirmation names the horizon that is removed
    expect(within(dialog).getByText('week')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.url).toBe('/api/kanban/horizons')
    expect(writes[0]?.body).toEqual({ action: 'remove', name: 'week' })
  })
})
