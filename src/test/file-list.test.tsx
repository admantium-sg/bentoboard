import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({ pathname: '/file-list' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}))

function treeResponse(): Response {
  return new Response(JSON.stringify({
    path: '',
    count: 5,
    tree: [
      {
        name: 'projects',
        path: 'projects',
        type: 'directory',
        children: [
          {
            name: 'bentoboard',
            path: 'projects/bentoboard',
            type: 'directory',
            children: [
              { name: 'BENTO-001-first.md', path: 'projects/bentoboard/BENTO-001-first.md', type: 'file', size: 120 },
            ],
          },
        ],
      },
      { name: 'research', path: 'research', type: 'directory', children: [] },
      { name: 'README.md', path: 'README.md', type: 'file', size: 42 },
      { name: 'done.md', path: 'done.md', type: 'file', size: 24, done: true },
      { name: 'config.xml', path: 'config.xml', type: 'file', size: 64 },
    ],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('file list', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders every folder of the repository, starting at its root', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    expect(await screen.findByText('projects')).toBeTruthy()
    expect(screen.getByText('research')).toBeTruthy()
    expect(screen.getByText('README.md')).toBeTruthy()
    // the folders of the root are open, so the board shows its own folder
    expect(screen.getByText('bentoboard')).toBeTruthy()
  })

  it('opens a folder of the tree on a click', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    const folder = await screen.findByText('bentoboard')
    expect(screen.queryByText('BENTO-001-first.md')).toBeNull()

    fireEvent.click(folder)

    await waitFor(() => expect(screen.getByText('BENTO-001-first.md')).toBeTruthy())
  })

  it('links a file to the document editor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'README.md' }).getAttribute('href')).toBe('/docs/README.md')
    })
  })

  it('counts the folders and the files of the tree', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    expect(await screen.findByText('3 folders')).toBeTruthy()
    expect(screen.getByText('4 files')).toBeTruthy()
  })

  it('shows a checkmark and a lighter row for a done file', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    const check = await screen.findByLabelText('Done')
    // the checkmark stands next to the file icon, on the left of the row
    const row = check.closest('div')
    expect(row?.textContent).toContain('done.md')
    expect(row?.getAttribute('style')).toContain('var(--done-bg)')

    // an open file keeps its row as it was
    const open = (await screen.findByText('README.md')).closest('div')
    expect(open?.getAttribute('style') ?? '').not.toContain('var(--done-bg)')
    expect(screen.getAllByLabelText('Done').length).toBe(1)
  })

  it('offers the delete action on every file, also without a viewer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    expect(await screen.findByText('README.md')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Delete README.md' })).toBeTruthy()
    // a file without a viewer is plain text, it has no link, but it can be deleted
    expect(screen.getByText('config.xml')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'config.xml' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete config.xml' })).toBeTruthy()
  })

  it('deletes a file after the confirmation and loads the tree again', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return treeResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    const trash = await screen.findByRole('button', { name: 'Delete config.xml' })
    fireEvent.click(trash)

    // the dialog names the file before anything is deleted
    expect(await screen.findByText(/This deletes the file "config.xml"/)).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      const deletes = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE')
      expect(deletes).toHaveLength(1)
      const [url, init] = deletes[0] as [string, RequestInit]
      expect(url).toBe('/api/fs/delete')
      expect(JSON.parse(String(init.body))).toEqual({ path: 'config.xml' })
    })

    // the tree is loaded again after the delete
    await waitFor(() => {
      const trees = fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/fs/tree'))
      expect(trees.length).toBeGreaterThan(1)
    })
  })
})
