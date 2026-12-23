import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
      { name: 'second.md', path: 'second.md', type: 'file', size: 34, modifiedAt: '2026-12-20T08:00:00Z' },
      { name: 'third.md', path: 'third.md', type: 'file', size: 8, modifiedAt: '2026-07-01T10:00:00Z', done: true },
    ],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

/** The names of the files of the inbox, in the order they are shown. */
function fileOrder(): string[] {
  return screen.getAllByRole('link').map((link) => link.textContent ?? '')
}

describe('inbox page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    // the order of the inbox lives in a cookie, it must not leak into the next test
    document.cookie = 'bentoboard:inbox-sort=; path=/; max-age=0'
  })

  it('takes the attachments of a new note', async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null })
      if (url === '/api/fs/images') {
        return new Response(
          JSON.stringify({
            success: true,
            path: 'bentoboard/inbox/idea.assets/photo.png',
            name: 'photo.png',
            link: 'idea.assets/photo.png',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (method === 'POST') {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return treeResponse()
    }))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))
    await screen.findByText('first.md')

    fireEvent.click(screen.getByRole('button', { name: /New File/ }))
    const dialog = await screen.findByRole('dialog')

    const input = within(dialog).getByLabelText('Add image')
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'photo.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })
    // the picked image is shown in the dialog
    expect(within(dialog).getByText('photo.png')).toBeTruthy()

    fireEvent.change(within(dialog).getByPlaceholderText('My new item'), { target: { value: 'Idea' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      const post = calls.find((call) => call.url === '/api/fs/images' && call.method === 'POST')
      expect(post).toBeTruthy()
      expect((post?.body as { document: string }).document).toBe('bentoboard/inbox/idea.md')
      expect((post?.body as { name: string }).name).toBe('photo.png')
      // The document goes into the note with the anchor of the picture.
      const write = (post?.body as { write: { before: string; after: string; alt: string } }).write
      expect(write.before).toBe('# Idea\n\n')
      expect(write.after).toBe('')
      expect(write.alt).toBe('photo')
    })

    // The note is written before the picture goes into it.
    const created = calls.find((call) => call.url.includes('/api/docs/') && call.method === 'POST')
    expect(created).toBeTruthy()
    expect(calls.indexOf(created as never)).toBeLessThan(
      calls.indexOf(calls.find((call) => call.url === '/api/fs/images' && call.method === 'POST') as never)
    )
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
    expect(screen.getByText('2026-12-20 09:00 CET')).toBeTruthy()
    expect(screen.getByText('2026-07-01 12:00 CEST')).toBeTruthy()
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

  it('sorts the items by their modification date, the newest first', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    await screen.findByText('first.md')
    // the name order is the default
    expect(fileOrder()).toEqual(['first.md', 'second.md', 'third.md'])

    fireEvent.click(screen.getByRole('button', { name: 'Sort files by modification time' }))

    await waitFor(() => {
      expect(fileOrder()).toEqual(['second.md', 'first.md', 'third.md'])
    })

    // the toggle switches the order back to the name
    fireEvent.click(screen.getByRole('button', { name: 'Sort files by name' }))

    await waitFor(() => {
      expect(fileOrder()).toEqual(['first.md', 'second.md', 'third.md'])
    })
  })

  it('keeps the order when the list is loaded again', async () => {
    const fetchMock = vi.fn(async () => treeResponse())
    vi.stubGlobal('fetch', fetchMock)

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    await screen.findByText('first.md')
    fireEvent.click(screen.getByRole('button', { name: 'Sort files by modification time' }))
    await waitFor(() => {
      expect(fileOrder()).toEqual(['second.md', 'first.md', 'third.md'])
    })

    // the page loads the inbox again when the window regains focus
    const calls = fetchMock.mock.calls.length
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(calls)
    })

    // the order the user has chosen is still there
    expect(fileOrder()).toEqual(['second.md', 'first.md', 'third.md'])
  })

  it('keeps the order after the page is loaded again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    const first = render(createElement(InboxPage))

    await screen.findByText('first.md')
    fireEvent.click(screen.getByRole('button', { name: 'Sort files by modification time' }))
    await waitFor(() => {
      expect(fileOrder()).toEqual(['second.md', 'first.md', 'third.md'])
    })

    // the page is loaded again, the order comes out of the cookie
    first.unmount()
    render(createElement(InboxPage))

    await screen.findByText('first.md')
    await waitFor(() => {
      expect(fileOrder()).toEqual(['second.md', 'first.md', 'third.md'])
    })
  })
})
