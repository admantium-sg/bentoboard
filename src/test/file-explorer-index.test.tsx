import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/workspace',
  useRouter: () => ({ push: vi.fn() }),
}))

describe('workspace root page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('lists the workspace root returned by the listing API', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) !== '/api/fs/ls?path=') throw new Error(`Unexpected fetch to ${String(input)}`)
      return new Response(JSON.stringify({
        entries: [
          { name: 'projects', path: 'projects', type: 'directory' },
          { name: 'note.md', path: 'note.md', type: 'file' },
        ],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: WorkspaceIndexPage } = await import('../app/(app)/workspace/page')
    render(createElement(WorkspaceIndexPage))

    expect(await screen.findByRole('link', { name: 'Projects' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('/projects')
    expect((await screen.findByRole('link', { name: 'note.md' })).getAttribute('href')).toBe('/docs/note.md')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/fs/ls?path=', expect.anything()))
  })
})
