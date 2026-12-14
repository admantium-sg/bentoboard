import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))
const nav = vi.hoisted(() => ({ pathname: '/docs/research/what%3Fwhy%23note.md' }))

vi.mock('next/navigation', () => ({
  // The URL holds the path of the file: the segments are encoded there.
  usePathname: () => nav.pathname,
  useRouter: () => router,
}))

const ENCODED = '/api/docs/research/what%3Fwhy%23note.md'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

vi.setConfig({ testTimeout: 15000 })

describe('document editor URLs', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    router.back.mockClear()
    router.push.mockClear()
    nav.pathname = '/docs/research/what%3Fwhy%23note.md'
  })

  it('encodes every path segment on both load and save', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
      if (url === ENCODED) return jsonResponse({ content: '# Original', hash: 'abc', title: 'Original' })
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(ENCODED, expect.anything()))

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '# Changed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(ENCODED, expect.objectContaining({ method: 'POST' })))
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('what?why'))).toBe(false)
  })

  it('loads and saves a file with a space in its name', async () => {
    nav.pathname = '/docs/inbox/Agent%20Tools.md'
    const encoded = '/api/docs/inbox/Agent%20Tools.md'
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
      if (url === encoded) return jsonResponse({ content: '# Agent Tools', hash: 'abc', title: 'Agent Tools' })
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(encoded, expect.anything()))

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '# Changed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(encoded, expect.objectContaining({ method: 'POST' })))
    // The path is encoded once: the API decodes it and finds the file.
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('%2520'))).toBe(false)
  })

  it('asks before leaving an edited document', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
      if (url === ENCODED) return jsonResponse({ content: '# Original', hash: 'abc', title: 'Original' })
      throw new Error(`Unexpected fetch to ${url}`)
    }))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '# Changed' } })
    fireEvent.click(screen.getByRole('button', { name: /Back to Research/ }))

    expect(router.back).not.toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('encodes special characters in document links', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/fs/file-list')) {
        return jsonResponse({
          path: 'inbox',
          tree: [{ name: 'what?why#note.md', path: 'what?why#note.md', type: 'file' }],
        })
      }
      return jsonResponse({ docs: [] })
    }))
    const { default: InboxPage } = await import('../app/(app)/inbox/page')

    render(createElement(InboxPage))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'what?why#note.md' }).getAttribute('href'))
        .toBe('/docs/bentoboard/inbox/what%3Fwhy%23note.md')
    })
  })
})
