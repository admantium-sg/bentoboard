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
    count: 4,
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
    expect(screen.getByText('2 files')).toBeTruthy()
  })
})
