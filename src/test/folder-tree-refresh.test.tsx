import { createElement } from 'react'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { REFRESH_INTERVAL_MS, useFolderTree } from '../lib/use-folder-tree'

const navigation = vi.hoisted(() => ({ pathname: '/file-list' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}))

function treeResponse(name: string): Response {
  return new Response(
    JSON.stringify({
      path: 'bentoboard/inbox',
      count: 1,
      tree: [{ name, path: name, type: 'file', size: 12, modifiedAt: '2026-12-14T10:00:00Z' }],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

function focusWindow() {
  window.dispatchEvent(new Event('focus'))
}

/** A tree with a folder that holds a folder. */
function folderTreeResponse(): Response {
  return new Response(
    JSON.stringify({
      path: '',
      count: 2,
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
                  children: [{ name: 'BENTO-001-first.md', path: 'bentoboard/projects/bentoboard/BENTO-001-first.md', type: 'file', size: 12 }],
                },
              ],
            },
          ],
        },
      ],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

describe('the folder tree of the workspace', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('loads the folder again when the window regains focus', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(treeResponse('first.md'))
      .mockResolvedValueOnce(treeResponse('second.md'))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFolderTree('bentoboard/inbox'))
    await waitFor(() => expect(result.current.files).toHaveLength(1))
    expect(result.current.files[0].name).toBe('first.md')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/fs/file-list?path=bentoboard/inbox')

    await act(async () => {
      focusWindow()
    })

    await waitFor(() => expect(result.current.files[0].name).toBe('second.md'))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('loads the folder again on every interval while the page is visible', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => treeResponse('first.md'))
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => useFolderTree('bentoboard/inbox'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS)
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await act(async () => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS)
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('does not poll while the tab is in the background', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => treeResponse('first.md'))
    vi.stubGlobal('fetch', fetchMock)
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    renderHook(() => useFolderTree('bentoboard/inbox'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS * 3)
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // the tab comes back into the foreground → the folder is loaded again
    visibility.mockReturnValue('visible')
    await act(async () => {
      focusWindow()
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('never runs two requests at the same time', async () => {
    let resolveRequest: (value: Response) => void = () => {}
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFolderTree('bentoboard/inbox'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    // the focus comes while the request runs → no second request
    await act(async () => {
      focusWindow()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveRequest(treeResponse('first.md'))
    })
    await waitFor(() => expect(result.current.files).toHaveLength(1))

    // the next focus loads the folder again
    await act(async () => {
      focusWindow()
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('aborts the request when the view is closed', async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { unmount } = renderHook(() => useFolderTree('bentoboard/inbox'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const signal = (fetchMock.mock.calls[0][1] as RequestInit | undefined)?.signal
    expect(signal?.aborted).toBe(false)

    unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('keeps the list on the screen when a refresh fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(treeResponse('first.md'))
      .mockResolvedValueOnce(new Response('nope', { status: 500 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFolderTree('bentoboard/inbox'))
    await waitFor(() => expect(result.current.files).toHaveLength(1))

    await act(async () => {
      focusWindow()
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    expect(result.current.files[0].name).toBe('first.md')
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })

  it('keeps the folders the user opened when the list is refreshed', async () => {
    const fetchMock = vi.fn(async () => folderTreeResponse())
    vi.stubGlobal('fetch', fetchMock)

    const { default: FileListPage } = await import('../app/(app)/file-list/page')
    render(createElement(FileListPage))

    const projects = await screen.findByText('projects')
    fireEvent.click(projects)
    await waitFor(() => expect(screen.getAllByText('bentoboard').length).toBe(2))

    await act(async () => {
      focusWindow()
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    // the folder the user opened is still open
    expect(screen.getAllByText('bentoboard').length).toBe(2)
  })

  it('shows a file of another writer in the open inbox', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(treeResponse('first.md'))
      .mockResolvedValueOnce(treeResponse('second.md'))
    vi.stubGlobal('fetch', fetchMock)

    const { default: InboxPage } = await import('../app/(app)/inbox/page')
    render(createElement(InboxPage))

    expect((await screen.findAllByText('first.md')).length).toBeGreaterThan(0)

    await act(async () => {
      focusWindow()
    })

    expect((await screen.findAllByText('second.md')).length).toBeGreaterThan(0)
    expect(screen.queryAllByText('first.md')).toHaveLength(0)
  })
})
