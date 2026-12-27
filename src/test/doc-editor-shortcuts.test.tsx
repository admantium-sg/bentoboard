import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))
const nav = vi.hoisted(() => ({ pathname: '/docs/research/notes.md' }))

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => router,
}))

const ENCODED = '/api/docs/research/notes.md'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/** The document of the test: it is loaded from the API and written back to it. */
function fetchMock(save: () => Response) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === ENCODED && init?.method === 'POST') return save()
    if (url === ENCODED) return jsonResponse({ content: '# Original', hash: 'abc', title: 'Notes' })
    if (url.startsWith('/api/fs/images')) return jsonResponse({ images: [] })
    if (url.startsWith('/api/leave-tracker/entries')) return jsonResponse({ entry: null })
    throw new Error(`Unexpected fetch to ${url}`)
  })
}

vi.setConfig({ testTimeout: 30000 })

async function renderPage() {
  const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
  render(createElement(DocEditorPage))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy(), { timeout: 5000 })
}

/** The textarea of the editor; it appears when the editor is open. */
async function findTextarea(): Promise<HTMLTextAreaElement> {
  return (await screen.findByRole('textbox', {}, { timeout: 5000 })) as HTMLTextAreaElement
}

describe('the shortcuts of the document', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    router.back.mockClear()
    router.push.mockClear()
    nav.pathname = '/docs/research/notes.md'
  })

  it('opens the editor with Alt+e', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e', altKey: true })

    await findTextarea()
  })

  it('saves the document with Alt+Enter and inserts no newline', async () => {
    const fetch = fetchMock(() => jsonResponse({ hash: 'def' }))
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e', altKey: true })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })

    // The key is swallowed by the shortcut: the text keeps its content.
    expect(fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })).toBe(false)

    await waitFor(() =>
      expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(true)
    )
    expect(textarea.value).toBe('# Changed')
  })

  it('writes the document with the hash of the server', async () => {
    const fetch = fetchMock(() => jsonResponse({ hash: 'def' }))
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e', altKey: true })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })

    await waitFor(() => {
      const post = fetch.mock.calls.find((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')
      expect(post).toBeTruthy()
      const body = JSON.parse(String((post![1] as RequestInit).body))
      expect(body.content).toBe('# Changed')
      expect(body.expectedHash).toBe('abc')
    })
  })

  it('refuses a document that changed in the meantime', async () => {
    vi.stubGlobal(
      'fetch',
      fetchMock(() => jsonResponse({ message: 'Document changed since you started editing' }, 409))
    )
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e', altKey: true })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })

    await waitFor(() =>
      expect(screen.getByText('Document changed since you started editing')).toBeTruthy()
    )
  })

  it('does nothing while a dialog of the view is open', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.click(screen.getByRole('button', { name: /Images/ }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy(), { timeout: 5000 })

    fireEvent.keyDown(document.body, { key: 'e', altKey: true })

    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('shows the shortcut next to the label of the buttons', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    const edit = screen.getByRole('button', { name: 'Edit' })
    expect(edit.textContent).toContain('Alt+E')

    fireEvent.keyDown(document.body, { key: 'e', altKey: true })
    const save = await screen.findByRole('button', { name: 'Save' }, { timeout: 5000 })
    expect(save.textContent).toContain('Alt+Enter')
  })
})
