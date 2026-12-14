import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({
  pathname: '/docs/notes.md',
  push: vi.fn(),
  back: vi.fn(),
  params: { path: ['notes.md'] },
}))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useParams: () => navigation.params,
  useRouter: () => ({ push: navigation.push, back: navigation.back }),
}))

function treeResponse(): Response {
  return new Response(JSON.stringify({
    path: '',
    count: 3,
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
    ],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

function docResponse(): Response {
  return new Response(JSON.stringify({ content: '# Notes\n', hash: 'abc', title: 'Notes' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

/** The tree request and the delete request are told apart by the method. */
function stubFetch(): ReturnType<typeof vi.fn> {
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') return new Response(JSON.stringify({ success: true }), { status: 200 })
    if (String(url).includes('/api/docs/')) return docResponse()
    if (String(url).includes('/api/leave-tracker/')) {
      return new Response(JSON.stringify({ entry: null }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return treeResponse()
  })
  vi.stubGlobal('fetch', request)
  return request
}

function deletedPaths(request: ReturnType<typeof vi.fn>): string[] {
  return request.mock.calls
    .filter((call) => (call[1] as RequestInit | undefined)?.method === 'DELETE')
    .map((call) => JSON.parse(((call[1] as RequestInit).body as string)).path)
}

/** The confirm button of the open dialog. */
function confirmButton(): HTMLElement {
  return within(screen.getByRole('dialog')).getByText('Delete')
}

describe('file explorer: deleting a folder', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.push.mockClear()
  })

  it('puts a trash icon on every row', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    expect(await screen.findByLabelText('Delete projects')).toBeTruthy()
    expect(screen.getByLabelText('Delete research')).toBeTruthy()
    // a file carries a trash icon as well, it is deleted from the tree
    expect(screen.getByLabelText('Delete README.md')).toBeTruthy()
  })

  it('places the dialog in the window, not in the list it belongs to', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    const { container } = render(createElement(FileListPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))

    const dialog = screen.getByRole('dialog')
    // the dialog is a child of the body: a card with a backdrop-filter would bind it
    // to the card, and in a long list it would land far below the fold
    expect(document.body.contains(dialog)).toBe(true)
    expect(container.contains(dialog)).toBe(false)
  })

  it('warns before it deletes and names the files that go with the folder', async () => {
    const request = stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))

    expect(screen.getByText('Delete folder')).toBeTruthy()
    expect(screen.getByText('This deletes the folder "projects" and the 1 file in it.')).toBeTruthy()
    expect(deletedPaths(request)).toEqual([])
  })

  it('deletes nothing when the warning is cancelled', async () => {
    const request = stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))
    fireEvent.click(screen.getByText('Cancel'))

    await waitFor(() => expect(screen.queryByText('Delete folder')).toBeNull())
    expect(deletedPaths(request)).toEqual([])
  })

  it('deletes the folder recursively after the confirmation and loads the tree again', async () => {
    const request = stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))
    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['projects']))
    // the tree is loaded again, so the folder is gone
    await waitFor(() => {
      const treeCalls = request.mock.calls.filter((call) => String(call[0]).includes('/api/fs/file-list'))
      expect(treeCalls.length).toBeGreaterThan(1)
    })
  })

  it('deletes the folder inside its own root', async () => {
    const request = stubFetch()

    const { default: SkillsPage } = await import('../app/(app)/skills/page')
    render(createElement(SkillsPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))
    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['bentoboard/skills/projects']))
  })
})

describe('file view: deleting the open file', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.push.mockClear()
    window.sessionStorage.clear()
  })

  it('has a delete button that asks first', async () => {
    const request = stubFetch()

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))

    fireEvent.click(await screen.findByText('Delete'))

    expect(screen.getByText('Delete file')).toBeTruthy()
    expect(screen.getByText('This deletes the file "notes.md".')).toBeTruthy()
    expect(deletedPaths(request)).toEqual([])
  })

  it('deletes the file and returns to the parent folder', async () => {
    const request = stubFetch()

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))

    fireEvent.click(await screen.findByText('Delete'))
    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['notes.md']))
    expect(navigation.push).toHaveBeenCalledWith('/file-explorer')
  })

  it('returns to the explorer the file was opened from', async () => {
    const request = stubFetch()
    window.sessionStorage.setItem('bentoboard:last-explorer-path', '/file-list')

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))

    fireEvent.click(await screen.findByText('Delete'))
    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['notes.md']))
    expect(navigation.push).toHaveBeenCalledWith('/file-list')
  })

  it('returns to the folder of the file when no explorer is known', async () => {
    const request = stubFetch()
    window.sessionStorage.clear()
    navigation.pathname = '/docs/projects/bentoboard/BENTO-001-first.md'

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))

    fireEvent.click(await screen.findByText('Delete'))
    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['projects/bentoboard/BENTO-001-first.md']))
    expect(navigation.push).toHaveBeenCalledWith('/file-explorer/projects/bentoboard')
    navigation.pathname = '/docs/notes.md'
  })

  it('keeps the file when the warning is cancelled', async () => {
    const request = stubFetch()

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(createElement(DocEditorPage))

    fireEvent.click(await screen.findByText('Delete'))
    fireEvent.click(screen.getByText('Cancel'))

    await waitFor(() => expect(screen.queryByText('Delete file')).toBeNull())
    expect(deletedPaths(request)).toEqual([])
  })
})

describe('the last explorer path', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    window.sessionStorage.clear()
    navigation.pathname = '/docs/notes.md'
  })

  it('is remembered by the file explorer', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    await screen.findByLabelText('Delete projects')
    expect(window.sessionStorage.getItem('bentoboard:last-explorer-path')).toBe('/file-list')
  })

  it('is remembered by the folder browser with the folder it shows', async () => {
    stubFetch()
    navigation.pathname = '/file-explorer/projects/bentoboard'

    const { default: FileExplorerPage } = await import('../app/(app)/file-explorer/[...path]/page')
    render(createElement(FileExplorerPage))

    await waitFor(() =>
      expect(window.sessionStorage.getItem('bentoboard:last-explorer-path')).toBe('/file-explorer/projects/bentoboard')
    )
  })
})
