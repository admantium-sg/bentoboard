import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

function treeResponse(): Response {
  return new Response(JSON.stringify({
    path: 'bentoboard/inbox',
    count: 2,
    tree: [
      {
        name: 'ideas',
        path: 'ideas',
        type: 'directory',
        children: [
          { name: 'first.md', path: 'ideas/first.md', type: 'file', size: 12, modifiedAt: '2026-12-02T18:13:00Z' },
        ],
      },
      { name: 'second.md', path: 'second.md', type: 'file', size: 34, modifiedAt: '2026-07-01T10:00:00Z' },
      { name: 'third.md', path: 'third.md', type: 'file', size: 8, modifiedAt: '2026-07-01T10:00:00Z', done: true },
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
    expect(screen.getByText('3 files')).toBeTruthy()
  })

  it('links every file to the document editor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'first.md' }).getAttribute('href'))
        .toBe('/docs/bentoboard/inbox/ideas/first.md')
    })
    expect(screen.getByRole('link', { name: 'second.md' }).getAttribute('href'))
      .toBe('/docs/bentoboard/inbox/second.md')
  })

  it('shows the last modified time of every file in Berlin time', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    expect(await screen.findByText('2026-12-02 19:13 CET')).toBeTruthy()
    expect(screen.getAllByText('2026-07-01 12:00 CEST').length).toBe(2)
  })

  it('shows a checkmark before the name of a done file', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    const done = await screen.findByLabelText('Done')
    const row = done.closest('div')
    expect(row?.textContent).toContain('third.md')
    // The open files keep the icon of a document.
    expect(screen.getAllByLabelText('Done').length).toBe(1)
  })
})
