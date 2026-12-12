import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'

import ConnectPage from '../app/(app)/connect/page'

const reload = vi.hoisted(() => vi.fn())

vi.mock('../lib/reload', () => ({ reloadToStartPage: vi.fn(), reloadToWorkspace: reload }))

const repositories = [
  {
    id: 1,
    name: 'Site',
    fullName: 'alice/site',
    defaultBranch: 'main',
    htmlUrl: 'https://github.com/alice/site',
  },
  {
    id: 2,
    name: 'Notes',
    fullName: 'alice/notes',
    defaultBranch: 'main',
    htmlUrl: 'https://github.com/alice/notes',
  },
]

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function stubFetch(options: { stage?: string; error?: string; postOk?: boolean } = {}): typeof fetch {
  const stage = options.stage ?? 'cloning'
  return vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    if (url.endsWith('/api/github/repos')) return Promise.resolve(jsonResponse(repositories))
    if (url.endsWith('/api/github/connect') && init?.method === 'POST') {
      if (options.postOk === false) return Promise.resolve(jsonResponse({ error: 'nope' }, 500))
      return Promise.resolve(jsonResponse({ stage: 'queued' }, 202))
    }
    if (url.endsWith('/api/github/connect/status')) {
      return Promise.resolve(jsonResponse({ stage, error: options.error ?? '' }))
    }
    throw new Error(`Unexpected fetch to ${url}`)
  })
}

async function rowButton(name: string): Promise<HTMLButtonElement> {
  return screen.findByRole('button', { name: new RegExp(name, 'i') }) as Promise<HTMLButtonElement>
}

describe('the connect page', () => {
  beforeEach(() => {
    reload.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('explains what the list is and what a click does', async () => {
    vi.stubGlobal('fetch', stubFetch())

    render(createElement(ConnectPage))

    expect(
      await screen.findByText(/One repository holds all your workspaces/i)
    ).toBeTruthy()
    expect(screen.getByText(/BentoBoard clones it/i)).toBeTruthy()
  })

  it('gives a repository row a hover state', async () => {
    vi.stubGlobal('fetch', stubFetch())

    render(createElement(ConnectPage))

    const button = await screen.findByRole('button', { name: /Site/i })
    expect(button.className).toContain('hover:bg-')
  })

  it('shows the progress inside the clicked row', async () => {
    vi.stubGlobal('fetch', stubFetch({ stage: 'cloning' }))

    render(createElement(ConnectPage))
    const button = await rowButton('Site')
    button.click()

    const status = await screen.findByRole('status', { name: /Cloning the repository/i })
    const row = status.closest('div.rounded-xl')
    expect(row?.textContent).toContain('alice/site')
    expect(status.textContent).not.toContain('cloning')
  })

  it('dims the other rows and makes them unclickable while a connection runs', async () => {
    vi.stubGlobal('fetch', stubFetch({ stage: 'cloning' }))

    render(createElement(ConnectPage))
    const button = await rowButton('Site')
    button.click()

    await screen.findByRole('status', { name: /Cloning the repository/i })
    const other = await rowButton('Notes')
    expect(other.disabled).toBe(true)
    expect(other.closest('div.rounded-xl')?.className).toContain('opacity-40')
  })

  it('names every stage in a readable wording', async () => {
    const expectations: [string, RegExp][] = [
      ['cloning', /Cloning the repository/i],
      ['listing', /Reading the repository/i],
      ['preparing', /Preparing the workspace/i],
      ['publishing', /Publishing the first commit/i],
    ]

    for (const [stage, label] of expectations) {
      vi.stubGlobal('fetch', stubFetch({ stage }))
      render(createElement(ConnectPage))
      const button = await rowButton('Site')
      button.click()

      expect(await screen.findByRole('status', { name: label })).toBeTruthy()
      cleanup()
    }
  })

  it('shows the error and the retry inside the row', async () => {
    vi.stubGlobal('fetch', stubFetch({ stage: 'failed', error: 'The clone failed' }))

    render(createElement(ConnectPage))
    const button = await rowButton('Site')
    button.click()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('The clone failed')
    const row = alert.closest('div.rounded-xl')
    expect(row?.textContent).toContain('alice/site')
    const retry = within(row as HTMLElement).getByRole('button', { name: 'Retry' })
    expect(retry).toBeTruthy()
  })

  it('has no connection panel next to the list', async () => {
    vi.stubGlobal('fetch', stubFetch())

    render(createElement(ConnectPage))

    await screen.findByRole('button', { name: /Site/i })
    expect(screen.queryByLabelText('Connection status')).toBeNull()
    expect(screen.queryByText('Select a repository to connect.')).toBeNull()
  })

  it('counts down and reloads the workspace after the connection succeeded', async () => {
    vi.stubGlobal('fetch', stubFetch({ stage: 'done' }))

    render(createElement(ConnectPage))
    const button = await rowButton('Site')
    button.click()

    const reloadStatus = await screen.findByRole('status', { name: 'Reloading app' }, { timeout: 5000 })
    expect(reloadStatus.textContent).toContain('3')

    await waitFor(() => expect(screen.getByRole('status', { name: 'Reloading app' }).textContent).toContain('2'), { timeout: 5000 })
    await waitFor(() => expect(screen.getByRole('status', { name: 'Reloading app' }).textContent).toContain('1'), { timeout: 5000 })
    await waitFor(() => expect(reload).toHaveBeenCalled(), { timeout: 5000 })
  })

  it('aligns the progress block with the repository name', async () => {
    vi.stubGlobal('fetch', stubFetch({ stage: 'cloning' }))

    render(createElement(ConnectPage))
    const button = await rowButton('Site')
    button.click()

    const status = await screen.findByRole('status', { name: /Cloning the repository/i })
    const block = status.parentElement as HTMLElement

    // A fixed two-column grid: the icon column and the text column.
    expect(block.className).toContain('grid')
    expect(block.style.gridTemplateColumns).toBe('1.25rem minmax(0, 1fr)')
    // The spinner is the first column, the label the second one.
    const spinner = status.querySelector('span[aria-hidden="true"]')
    expect(spinner?.className).toContain('w-5')
    expect(status.className).toContain('col-span-2')
    // The distance from the spinner to the label is the distance between the columns.
    expect(status.className).toContain('gap-2')
    expect(block.className).toContain('gap-x-2')
  })

  it('does not report a failure when no connect job is running', async () => {
    vi.stubGlobal('fetch', stubFetch({ stage: 'idle' }))

    render(createElement(ConnectPage))
    const button = await rowButton('Site')
    button.click()

    const status = await screen.findByRole('status', { name: /No connection is running/i })
    expect(status.textContent).not.toContain('No connect job started')
    // Nothing failed: there is no error in the row.
    expect(screen.queryByRole('alert')).toBeNull()
    // The row waits for a new connect.
    const row = status.closest('div.rounded-xl') as HTMLElement
    expect(within(row).getByRole('button', { name: 'Connect' })).toBeTruthy()
  })

  it('puts the countdown into the same text column as the stage label', async () => {
    vi.stubGlobal('fetch', stubFetch({ stage: 'done' }))

    render(createElement(ConnectPage))
    const button = await rowButton('Site')
    button.click()

    const stage = await screen.findByRole('status', { name: 'Connected' })
    const countdown = await screen.findByRole('status', { name: 'Reloading app' })

    expect(stage.parentElement).toBe(countdown.parentElement)
    // The countdown keeps an even distance between the label and the number.
    expect(countdown.className).toContain('gap-1.5')
  })
})
