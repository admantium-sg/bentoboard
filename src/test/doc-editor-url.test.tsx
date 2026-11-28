import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useParams: () => ({ path: ['research', 'what?why#note.md'] }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}))

const ENCODED = '/api/docs/research/what%3Fwhy%23note.md'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

describe('document editor URLs', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('encodes every path segment on both load and save', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
      if (url === ENCODED) return jsonResponse({ content: '# Original', hash: 'abc', title: 'Original' })
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: DocEditorPage } = await import('../app/(app)/drafts/[...path]/page')
    render(createElement(DocEditorPage))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(ENCODED, expect.anything()))

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '# Changed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(ENCODED, expect.objectContaining({ method: 'POST' })))
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('what?why'))).toBe(false)
  })
})
