import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({ pathname: '/settings', push: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push, replace: vi.fn(), prefetch: vi.fn() }),
}))

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const connection = {
  connected: true,
  repository: 'alice/site',
  branch: 'main',
  status: { branch: 'main', ahead: 0, lastPushAt: '2026-12-04T10:00:00Z', lastResult: 'ok' },
}

const commit = {
  commit: {
    sha: 'abcdef1234567890',
    author: 'Fixture',
    date: '2026-12-04T10:00:00Z',
    message: 'docs: the first note',
  },
}

describe('the settings page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.push.mockClear()
  })

  async function renderSettings(fetchMock: ReturnType<typeof vi.fn>) {
    vi.stubGlobal('fetch', fetchMock)
    const { default: SettingsPage } = await import('../app/(app)/settings/page')
    render(createElement(SettingsPage))
  }

  function stubFetch(overrides: Record<string, () => Response> = {}) {
    return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init as RequestInit | undefined)?.method ?? 'GET'
      if (method === 'POST' && url.includes('/api/logout')) {
        return jsonResponse({ success: true })
      }
      for (const [pattern, response] of Object.entries(overrides)) {
        if (url.includes(pattern)) return response()
      }
      if (url.includes('/api/kanban/projects')) return jsonResponse({ projects: [] })
      if (url.includes('/api/github/connection')) return jsonResponse(connection)
      if (url.includes('/api/git/last-commit')) return jsonResponse(commit)
      return jsonResponse({ error: 'not found' }, 404)
    })
  }

  it('shows the repository, the last commit and the actions', async () => {
    await renderSettings(stubFetch())

    expect(await screen.findByText('Repository')).toBeTruthy()
    expect(screen.getByText('alice/site')).toBeTruthy()
    expect(screen.getByText('docs: the first note')).toBeTruthy()
    expect(screen.getByText(/Fixture/)).toBeTruthy()

    expect(screen.getByRole('button', { name: 'Sync' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change Repo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Logout' })).toBeTruthy()
  })

  it('syncs on demand', async () => {
    const fetchMock = stubFetch({
      '/api/git/sync': () => jsonResponse({ status: connection.status }),
    })
    await renderSettings(fetchMock)

    fireEvent.click(await screen.findByRole('button', { name: 'Sync' }))

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url, init]) =>
        String(url).includes('/api/git/sync') && (init as RequestInit | undefined)?.method === 'POST')
      expect(call).toBeTruthy()
    })
  })

  it('asks before the logout and then signs out', async () => {
    const fetchMock = stubFetch()
    await renderSettings(fetchMock)

    fireEvent.click(await screen.findByRole('button', { name: 'Logout' }))

    // The dialog asks first, nothing is deleted yet.
    expect(await screen.findByText('Log out')).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([url, init]) =>
      String(url).includes('/api/logout') && (init as RequestInit | undefined)?.method === 'POST'
    )).toHaveLength(0)

    const confirm = screen.getAllByRole('button', { name: 'Logout' })[1]
    fireEvent.click(confirm)

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url, init]) =>
        String(url).includes('/api/logout') && (init as RequestInit | undefined)?.method === 'POST')
      expect(call).toBeTruthy()
    })
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith('/'))
  })

  it('does not report a failure when no connect job is running', async () => {
    // The URLs are matched exactly: '/api/github/connect' is a prefix of
    // '/api/github/connection' and of the status URL.
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init as RequestInit | undefined)?.method ?? 'GET'
      if (url.includes('/api/kanban/projects')) return jsonResponse({ projects: [] })
      if (url.includes('/api/github/connection')) return jsonResponse(connection)
      if (url.includes('/api/git/last-commit')) return jsonResponse(commit)
      if (url.endsWith('/api/github/repos')) {
        return jsonResponse([
          { id: 7, fullName: 'alice/site', name: 'Site', defaultBranch: 'main' },
        ])
      }
      if (url.endsWith('/api/github/connect/status')) return jsonResponse({ stage: 'idle' })
      if (url.endsWith('/api/github/connect') && method === 'POST') {
        return jsonResponse({ stage: 'cloning' }, 202)
      }
      return jsonResponse({ error: 'not found' }, 404)
    })
    await renderSettings(fetchMock)

    fireEvent.click(await screen.findByRole('button', { name: 'Change Repo' }))
    fireEvent.click(await screen.findByRole('button', { name: /Site/ }))

    expect(await screen.findByText(/No connection is running/i)).toBeTruthy()
    // Nothing failed: the section shows no error.
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows a real connection error in the repository section', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init as RequestInit | undefined)?.method ?? 'GET'
      if (url.includes('/api/kanban/projects')) return jsonResponse({ projects: [] })
      if (url.includes('/api/github/connection')) return jsonResponse(connection)
      if (url.includes('/api/git/last-commit')) return jsonResponse(commit)
      if (url.endsWith('/api/github/repos')) {
        return jsonResponse([
          { id: 7, fullName: 'alice/site', name: 'Site', defaultBranch: 'main' },
        ])
      }
      if (url.endsWith('/api/github/connect/status')) {
        return jsonResponse({ stage: 'failed', error: 'cloning: the clone failed' })
      }
      if (url.endsWith('/api/github/connect') && method === 'POST') {
        return jsonResponse({ stage: 'cloning' }, 202)
      }
      return jsonResponse({ error: 'not found' }, 404)
    })
    await renderSettings(fetchMock)

    fireEvent.click(await screen.findByRole('button', { name: 'Change Repo' }))
    fireEvent.click(await screen.findByRole('button', { name: /Site/ }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('the clone failed')
  })

  it('shows the empty state without a repository', async () => {
    await renderSettings(stubFetch({
      '/api/github/connection': () => jsonResponse({ connected: false, repository: '', branch: '', status: null }),
    }))

    expect(await screen.findByText('No repository is connected.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Connect a repository' })).toBeTruthy()
  })
})
