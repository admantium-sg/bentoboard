import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({
  pathname: '/file-list',
  push: vi.fn(),
  back: vi.fn(),
  params: { path: [] as string[] },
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
      { name: 'README.md', path: 'README.md', type: 'file', size: 42 },
    ],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

/** The tree request and the delete request are told apart by the method. */
function stubFetch(): ReturnType<typeof vi.fn> {
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') return new Response(JSON.stringify({ success: true }), { status: 200 })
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

/** The row of a file or a folder — the background of the row is the area that selects. */
function rowOf(name: string): HTMLElement {
  const label = screen.getByText(name)
  const row = label.closest('div.group')
  if (row === null) throw new Error(`no row for ${name}`)
  return row as HTMLElement
}

/** The confirm button of the open dialog. */
function confirmButton(): HTMLElement {
  return within(screen.getByRole('dialog')).getByText('Delete')
}

describe('the file list: selecting rows', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.push.mockClear()
  })

  it('selects a row when the background of the row is clicked', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    fireEvent.click(await screen.findByText('README.md').then(() => rowOf('README.md')))

    expect(screen.getByText('1 selected')).toBeTruthy()
  })

  it('takes the selection back when the row is clicked again', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    await screen.findByText('README.md')
    fireEvent.click(rowOf('README.md'))
    expect(screen.getByText('1 selected')).toBeTruthy()

    fireEvent.click(rowOf('README.md'))
    expect(screen.queryByText('1 selected')).toBeNull()
  })

  it('holds more than one row in the selection', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    await screen.findByText('README.md')
    fireEvent.click(rowOf('README.md'))
    fireEvent.click(rowOf('research'))

    expect(screen.getByText('2 selected')).toBeTruthy()
  })

  it('clears the selection with the escape key', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    await screen.findByText('README.md')
    fireEvent.click(rowOf('README.md'))
    expect(screen.getByText('1 selected')).toBeTruthy()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByText('1 selected')).toBeNull()
  })

  it('does not select the row when the name of the file is clicked', async () => {
    stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    // the name of a folder opens it, without selecting the row
    fireEvent.click(await screen.findByText('research'))
    fireEvent.click(await screen.findByText('findings.md'))

    expect(screen.queryByText('1 selected')).toBeNull()
  })
})

describe('the file list: deleting a selection', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.push.mockClear()
  })

  it('asks one question and deletes the whole selection', async () => {
    const request = stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    await screen.findByText('README.md')
    fireEvent.click(rowOf('README.md'))
    fireEvent.click(rowOf('research'))

    // the trash can of any row deletes the selection
    fireEvent.click(screen.getByLabelText('Delete projects'))

    expect(screen.getByText('Delete selection')).toBeTruthy()
    expect(screen.getByText('Do you want to delete selected files/folders?')).toBeTruthy()
    // one question only: no name, no count of the files
    expect(screen.queryByText(/Are you sure you want to delete/)).toBeNull()
    expect(deletedPaths(request)).toEqual([])

    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['README.md', 'bentoboard/research']))
  })

  it('deletes nothing when the question is cancelled', async () => {
    const request = stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    await screen.findByText('README.md')
    fireEvent.click(rowOf('README.md'))
    fireEvent.click(screen.getByLabelText('Delete projects'))
    fireEvent.click(screen.getByText('Cancel'))

    await waitFor(() => expect(screen.queryByText('Delete selection')).toBeNull())
    expect(deletedPaths(request)).toEqual([])
  })

  it('names the file when nothing is selected', async () => {
    const request = stubFetch()

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))

    expect(screen.getByText('Delete folder')).toBeTruthy()
    expect(screen.getByText('This deletes the folder "projects" and the 1 file in it.')).toBeTruthy()
    expect(deletedPaths(request)).toEqual([])
  })
})
