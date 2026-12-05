import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))

vi.mock('next/navigation', () => ({
  useParams: () => ({ path: ['projects', 'bentoboard', 'backlog', 'BENTO-063-note.md'] }),
  useRouter: () => router,
}))

const DOC_PATH = 'projects/bentoboard/backlog/BENTO-063-note.md'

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
 * The stub answers the document and the leave status, and records the calls to the
 * leave tracker so the test can see what the button sent.
 */
function stubFetch(postStatus = 200, postBody: unknown = { entry: { path: DOC_PATH, status: 'done' } }) {
  const calls: Array<{ url: string; method: string; body: unknown }> = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null })

    if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
    if (url === '/api/leave-tracker/entries') return jsonResponse(postBody, postStatus)
    return jsonResponse({ content: '# BENTO-063', hash: 'abc', title: 'BENTO-063' })
  })

  vi.stubGlobal('fetch', fetchMock)
  return calls
}

async function openDocument() {
  const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
  render(<DocEditorPage />)
  return screen.findByRole('button', { name: /Mark Done/ })
}

describe('the document viewer: mark a file done', () => {
  it('sends the request and shows the done chip', async () => {
    const calls = stubFetch()
    const button = await openDocument()

    fireEvent.click(button)

    await waitFor(() => expect(screen.getByText('Done')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /Mark Done/ })).toBeNull()

    const post = calls.find((call) => call.url === '/api/leave-tracker/entries' && call.method === 'POST')
    expect(post).toBeTruthy()
    expect(post?.body).toEqual({ action: 'done', path: DOC_PATH })
  })

  it('shows the error of a refused request and keeps the button', async () => {
    const calls = stubFetch(404, { error: 'File not found in the repository: BENTO-063-note.md' })
    const button = await openDocument()

    fireEvent.click(button)

    await waitFor(() => {
      expect(screen.getByText('File not found in the repository: BENTO-063-note.md')).toBeTruthy()
    })
    // the file is not marked done, so the button is still there
    expect(screen.getByRole('button', { name: /Mark Done/ })).toBeTruthy()
    expect(screen.queryByText('Done')).toBeNull()

    const post = calls.find((call) => call.url === '/api/leave-tracker/entries' && call.method === 'POST')
    expect(post).toBeTruthy()
  })

  it('shows an error when the server sends none', async () => {
    stubFetch(500, {})
    const button = await openDocument()

    fireEvent.click(button)

    await waitFor(() => expect(screen.getByText('Failed to mark done (500)')).toBeTruthy())
    expect(screen.getByRole('button', { name: /Mark Done/ })).toBeTruthy()
  })
})
