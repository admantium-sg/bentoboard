import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/docs/projects/bentoboard/backlog/BENTO-063-note.md',
  useRouter: () => router,
}))

const DOC_PATH = 'projects/bentoboard/backlog/BENTO-063-note.md'
const DONE_CONTENT = '---\nstatus: done\n---\n\n# BENTO-063'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/**
 * The stub answers the document and the leave tracker. A request that fails can be
 * marked per action, so the "done" call succeeds and the "open" call does not.
 */
function stubFetch(options: { content?: string; failAction?: 'done' | 'open'; error?: string } = {}) {
  const calls: Array<{ url: string; method: string; body: unknown }> = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : null
    calls.push({ url, method, body })

    if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
    if (url === '/api/leave-tracker/entries') {
      const action = (body as { action?: string } | null)?.action
      if (options.failAction && action === options.failAction) {
        return jsonResponse({ error: options.error ?? 'Only a markdown file can be marked done' }, 400)
      }
      return jsonResponse({ entry: { path: DOC_PATH, status: 'done' }, done: action === 'done' })
    }
    return jsonResponse({ content: options.content ?? '# BENTO-063', hash: 'abc', title: 'BENTO-063' })
  })

  vi.stubGlobal('fetch', fetchMock)
  return calls
}

async function openDocument() {
  const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
  render(<DocEditorPage />)
  return screen.findByRole('button', { name: /Mark Done/ })
}

describe('the document viewer: the done button is a toggle', () => {
  it('opens the file again when the done button is pressed a second time', async () => {
    const calls = stubFetch()
    const button = await openDocument()

    fireEvent.click(button)

    const doneButton = await screen.findByRole('button', { name: 'Done' })
    expect(doneButton.getAttribute('aria-pressed')).toBe('true')
    expect(doneButton.getAttribute('title')).toBe('Mark as not done')

    fireEvent.click(doneButton)

    await waitFor(() => expect(screen.getByRole('button', { name: /Mark Done/ })).toBeTruthy())
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull()
    expect(screen.getByRole('button', { name: /Mark Done/ }).getAttribute('aria-pressed')).toBe('false')

    const posts = calls.filter((call) => call.url === '/api/leave-tracker/entries' && call.method === 'POST')
    expect(posts.map((post) => post.body)).toEqual([
      { action: 'done', path: DOC_PATH },
      { action: 'open', path: DOC_PATH },
    ])
  })

  it('follows the state of the file after a reload of the document', async () => {
    stubFetch({ content: DONE_CONTENT })

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    const doneButton = await screen.findByRole('button', { name: 'Done' })
    expect(doneButton.getAttribute('aria-pressed')).toBe('true')
  })

  it('shows the reason of the server and keeps the state when the open fails', async () => {
    stubFetch({ failAction: 'open', error: 'File not found in the repository: BENTO-063-note.md' })
    const button = await openDocument()

    fireEvent.click(button)
    const doneButton = await screen.findByRole('button', { name: 'Done' })
    fireEvent.click(doneButton)

    await waitFor(() => {
      expect(screen.getByText('File not found in the repository: BENTO-063-note.md')).toBeTruthy()
    })
    // The file is still done: the button keeps its state.
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Done' }).getAttribute('aria-pressed')).toBe('true')
  })
})
