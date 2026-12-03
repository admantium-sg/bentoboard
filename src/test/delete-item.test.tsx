import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), params: { path: ['notes.md'] } }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/docs/notes.md',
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

  it('puts a trash icon on every folder', async () => {
    stubFetch()

    const { default: FilesPage } = await import('../app/(app)/files/page')
    render(createElement(FilesPage))

    expect(await screen.findByLabelText('Delete projects')).toBeTruthy()
    expect(screen.getByLabelText('Delete research')).toBeTruthy()
    // a file has no trash icon in the tree, it is deleted in the file view
    expect(screen.queryByLabelText('Delete README.md')).toBeNull()
  })

  it('warns before it deletes and names the files that go with the folder', async () => {
    const request = stubFetch()

    const { default: FilesPage } = await import('../app/(app)/files/page')
    render(createElement(FilesPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))

    expect(screen.getByText('Delete folder')).toBeTruthy()
    expect(screen.getByText('This deletes the folder "projects" and the 1 file in it.')).toBeTruthy()
    expect(deletedPaths(request)).toEqual([])
  })

  it('deletes nothing when the warning is cancelled', async () => {
    const request = stubFetch()

    const { default: FilesPage } = await import('../app/(app)/files/page')
    render(createElement(FilesPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))
    fireEvent.click(screen.getByText('Cancel'))

    await waitFor(() => expect(screen.queryByText('Delete folder')).toBeNull())
    expect(deletedPaths(request)).toEqual([])
  })

  it('deletes the folder recursively after the confirmation and loads the tree again', async () => {
    const request = stubFetch()

    const { default: FilesPage } = await import('../app/(app)/files/page')
    render(createElement(FilesPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))
    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['projects']))
    // the tree is loaded again, so the folder is gone
    await waitFor(() => {
      const treeCalls = request.mock.calls.filter((call) => String(call[0]).includes('/api/fs/tree'))
      expect(treeCalls.length).toBeGreaterThan(1)
    })
  })

  it('deletes the folder inside its own root', async () => {
    const request = stubFetch()

    const { default: SkillsPage } = await import('../app/(app)/skills/page')
    render(createElement(SkillsPage))

    fireEvent.click(await screen.findByLabelText('Delete projects'))
    fireEvent.click(confirmButton())

    await waitFor(() => expect(deletedPaths(request)).toEqual(['skills/projects']))
  })
})

describe('file view: deleting the open file', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.push.mockClear()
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
    expect(navigation.push).toHaveBeenCalledWith('/workspace')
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
