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
        name: 'bentoboard',
        path: 'bentoboard',
        type: 'directory',
        children: [
          {
            name: 'projects',
            path: 'bentoboard/projects',
            type: 'directory',
            children: [
              {
                name: 'bentoboard',
                path: 'bentoboard/projects/bentoboard',
                type: 'directory',
                children: [
                  {
                    name: 'BENTO-001-first.md',
                    path: 'bentoboard/projects/bentoboard/BENTO-001-first.md',
                    type: 'file',
                    size: 120,
                  },
                ],
              },
            ],
          },
          {
            name: 'research',
            path: 'bentoboard/research',
            type: 'directory',
            children: [
              { name: 'findings.md', path: 'bentoboard/research/findings.md', type: 'file', size: 30 },
            ],
          },
        ],
      },
      { name: 'README.md', path: 'README.md', type: 'file', size: 42, modifiedAt: '2026-12-02T18:13:00Z' },
      { name: 'config.xml', path: 'config.xml', type: 'file', size: 64 },
      { name: 'done.md', path: 'done.md', type: 'file', size: 24, done: true, modifiedAt: '2026-12-01T18:13:00Z' },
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
    // the folders of the root are open, so the workspace shows its own folders
    expect(screen.getAllByText('bentoboard').length).toBeGreaterThan(0)
  })

  it('opens a folder of the tree on a click', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    const projects = await screen.findByText('projects')
    expect(screen.queryByText('BENTO-001-first.md')).toBeNull()

    fireEvent.click(projects)

    // the project folder of the board holds the ticket
    await waitFor(() => expect(screen.getAllByText('bentoboard').length).toBe(2))
    fireEvent.click(screen.getAllByText('bentoboard')[1])

    await waitFor(() => expect(screen.getByText('BENTO-001-first.md')).toBeTruthy())
  })

  it('links a document of the workspace to the document editor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    fireEvent.click(await screen.findByText('research'))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'findings.md' }).getAttribute('href'))
        .toBe('/docs/bentoboard/research/findings.md')
    })
  })

  it('does not link a file of the user to the document editor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    expect(await screen.findByText('README.md')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'README.md' })).toBeNull()
  })

  it('counts the folders and the files of the tree', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    expect(await screen.findByText('4 folders')).toBeTruthy()
    expect(screen.getByText('5 files')).toBeTruthy()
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

  it('shows the last change of every file and a placeholder when it is missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    const readme = await screen.findByText('README.md')
    const row = readme.closest('div')
    expect(row?.textContent).toContain('2026-12-02 19:13')
    // a file without a timestamp shows the placeholder, not an empty cell
    const config = (await screen.findByText('config.xml')).closest('div')
    expect(config?.textContent).toContain('—')
  })

  it('sorts the files by modification time and back to the name order', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    const { container } = render(createElement(FileListPage))

    const fileOrder = () => Array.from(container.querySelectorAll('.cursor-default'))
      .map((row) => row.textContent ?? '')
      .flatMap((text) => ['README.md', 'config.xml', 'done.md'].filter((name) => text.includes(name)))

    await screen.findByText('README.md')
    expect(fileOrder()).toEqual(['README.md', 'config.xml', 'done.md'])

    const toggle = await screen.findByRole('button', { name: 'Sort files by modification time' })
    fireEvent.click(toggle)

    expect(fileOrder()).toEqual(['README.md', 'done.md', 'config.xml'])

    fireEvent.click(screen.getByRole('button', { name: 'Sort files by name' }))
    expect(fileOrder()).toEqual(['README.md', 'config.xml', 'done.md'])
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
      const trees = fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/fs/file-list'))
      expect(trees.length).toBeGreaterThan(1)
    })
  })
})
