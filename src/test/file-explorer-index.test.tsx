import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/file-explorer',
  useRouter: () => ({ push: vi.fn() }),
}))

describe('file explorer root page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('lists the workspace root returned by the listing API', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) !== '/api/fs/file-explorer?path=') throw new Error(`Unexpected fetch to ${String(input)}`)
      return new Response(JSON.stringify({
        entries: [
          { name: 'bentoboard', path: 'bentoboard', type: 'directory' },
          { name: 'note.md', path: 'note.md', type: 'file' },
        ],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: FileExplorerIndexPage } = await import('../app/(app)/file-explorer/page')
    render(createElement(FileExplorerIndexPage))

    expect(await screen.findByRole('link', { name: 'Bentoboard' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Bentoboard' }).getAttribute('href')).toBe('/file-explorer/bentoboard')
    // a file of the user is no document of BentoBoard, so it has no link
    expect(await screen.findByText('note.md')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'note.md' })).toBeNull()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/fs/file-explorer?path=', expect.anything()))
  })

  it('keeps a click on a workspace folder inside the file explorer', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) !== '/api/fs/file-explorer?path=') throw new Error(`Unexpected fetch to ${String(input)}`)
      return new Response(JSON.stringify({
        entries: [
          { name: 'research', path: 'research', type: 'directory' },
          { name: 'inbox', path: 'inbox', type: 'directory' },
          { name: 'skills', path: 'skills', type: 'directory' },
        ],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: FileExplorerIndexPage } = await import('../app/(app)/file-explorer/page')
    render(createElement(FileExplorerIndexPage))

    expect((await screen.findByRole('link', { name: 'Research' })).getAttribute('href')).toBe('/file-explorer/research')
    expect(screen.getByRole('link', { name: 'Inbox' }).getAttribute('href')).toBe('/file-explorer/inbox')
    expect(screen.getByRole('link', { name: 'Skills' }).getAttribute('href')).toBe('/file-explorer/skills')
  })
})
