import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

function treeResponse(): Response {
  return new Response(JSON.stringify({
    path: 'inbox',
    count: 2,
    tree: [
      {
        name: 'ideas',
        path: 'ideas',
        type: 'directory',
        children: [
          { name: 'first.md', path: 'ideas/first.md', type: 'file', size: 12 },
        ],
      },
      { name: 'second.md', path: 'second.md', type: 'file', size: 34 },
    ],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('inbox page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows the files of the inbox as a flat list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    expect(await screen.findByText('first.md')).toBeTruthy()
    expect(screen.getAllByText('second.md').length).toBeGreaterThan(0)
    // no folder rows, only files
    expect(screen.queryByRole('button', { name: /ideas/ })).toBeNull()
    expect(screen.getByText('2 files')).toBeTruthy()
  })

  it('links every file to the document editor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'first.md' }).getAttribute('href'))
        .toBe('/docs/inbox/ideas/first.md')
    })
    expect(screen.getByRole('link', { name: 'second.md' }).getAttribute('href'))
      .toBe('/docs/inbox/second.md')
  })
})
