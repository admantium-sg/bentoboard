import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

import ConnectPage from '../app/(app)/connect/page'
import { MobileNav } from '../components/layout/MobileNav'
import { WorkspaceGuard } from '../components/layout/WorkspaceGuard'

vi.mock('../lib/reload', () => ({ reloadToStartPage: vi.fn() }))

const navigation = vi.hoisted(() => ({ pathname: '/' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

const STEPS = ['connected', 'listed', 'folders ready', 'ready']
const WORKSPACE_FOLDERS = ['projects', 'research', 'inbox']

const STAGE_LABELS: Record<string, string> = {
  cloning: 'Cloning the repository',
  listing: 'Reading the repository',
  preparing: 'Preparing the workspace',
  publishing: 'Publishing the first commit',
  done: 'Connected',
}

function labelFor(stage: string): string {
  return STAGE_LABELS[stage] ?? stage
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function setReducedMotion(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    }),
  })
}

function pendingWorkspaceFetch(): typeof fetch {
  return vi.fn((input: RequestInfo | URL): Promise<Response> => {
    const url = String(input)
    if (url.includes('/api/github/connect/status')) {
      return Promise.resolve(jsonResponse({ stage: 'done', project: 'alice/site' }))
    }
    if (url.includes('/api/git/status')) return Promise.resolve(jsonResponse({}, 401))
    if (url.includes('/api/fs/file-explorer?path=')) return new Promise<Response>(() => {})
    throw new Error(`Unexpected fetch to ${url}`)
  })
}

function renderPendingGuard() {
  return render(createElement(
    WorkspaceGuard,
    null,
    createElement('div', null, 'UNREAD FILE LIST'),
  ))
}

describe('workspace loading screen', () => {
  beforeEach(() => {
    navigation.pathname = '/inbox'
    setReducedMotion(false)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    setReducedMotion(false)
  })

  it('renders the landing page when the workspace response is HTML', async () => {
    navigation.pathname = '/'
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/github/connect/status')) return jsonResponse({ stage: 'failed' }, 401)
      if (url.includes('/api/git/status')) return jsonResponse({}, 401)
      return new Response('<!doctype html><html></html>', { status: 200 })
    }))

    renderPendingGuard()

    await waitFor(() => expect(screen.getByText('UNREAD FILE LIST')).toBeTruthy())
  })

  it('renders the connect page while no repository is chosen', async () => {
    navigation.pathname = '/connect'
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/github/connect/status')) return jsonResponse({ stage: 'failed' }, 401)
      if (url.includes('/api/git/status')) return jsonResponse({}, 401)
      return jsonResponse({ error: 'No GitHub repository is connected' }, 409)
    }))

    renderPendingGuard()

    await waitFor(() => expect(screen.getByText('UNREAD FILE LIST')).toBeTruthy())
  })

  it('shows a spinner, status label, repository name and four steps while the listing is pending', async () => {
    vi.stubGlobal('fetch', pendingWorkspaceFetch())

    renderPendingGuard()

    const status = screen.getByRole('status')
    await waitFor(() => expect(status.textContent).toContain('alice/site'))

    const spinner = status.querySelector('[aria-hidden="true"]')
    expect(spinner).not.toBeNull()
    expect(spinner?.className).toContain('animate-spin')

    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuemax')).toBe('4')
    for (const step of STEPS) {
      expect(screen.getByText(step)).toBeTruthy()
    }
    expect(screen.queryByText('UNREAD FILE LIST')).toBeNull()
  })

  it('drops the spinner animation when reduced motion is requested', async () => {
    setReducedMotion(true)
    vi.stubGlobal('fetch', pendingWorkspaceFetch())

    renderPendingGuard()

    const status = screen.getByRole('status')
    await waitFor(() => expect(status.textContent).toContain('alice/site'))

    const spinner = status.querySelector('[aria-hidden="true"]')
    expect(spinner).not.toBeNull()
    expect(spinner?.className).not.toContain('animate-spin')
    expect(spinner?.className).not.toContain('border-t-transparent')
  })

  it('renders children after the listing has been read', async () => {
    const fetchImpl = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input)
      if (url.includes('/api/github/connect/status')) {
        return Promise.resolve(jsonResponse({ stage: 'done', project: 'alice/site' }))
      }
      if (url.includes('/api/git/status')) return Promise.resolve(jsonResponse({}, 401))
      if (url.includes('/api/fs/file-explorer?path=')) {
        return Promise.resolve(jsonResponse({
          entries: WORKSPACE_FOLDERS.map((path) => ({ path, type: 'directory' })),
        }))
      }
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchImpl)

    renderPendingGuard()

    expect(await screen.findByText('UNREAD FILE LIST')).toBeTruthy()
  })

  it('renders the children when no connect job runs but the workspace is there', async () => {
    // The in-memory map lost the job — a restart of the server. The workspace is
    // still on the disk: the page loads, no connect job is reported.
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/github/connect/status')) return jsonResponse({ stage: 'idle' })
      if (url.includes('/api/git/status')) return jsonResponse({}, 401)
      if (url.includes('/api/fs/file-explorer?path=')) {
        return jsonResponse({
          entries: WORKSPACE_FOLDERS.map((path) => ({ path, type: 'directory' })),
        })
      }
      throw new Error(`Unexpected fetch to ${url}`)
    }))

    renderPendingGuard()

    expect(await screen.findByText('UNREAD FILE LIST')).toBeTruthy()
    expect(screen.queryByText('GitLab Token Expired')).toBeNull()
  })
})

describe('the workspace error screen', () => {
  beforeEach(() => {
    navigation.pathname = '/inbox'
    setReducedMotion(false)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    setReducedMotion(false)
  })

  function stubFailedWorkspace(error: string): typeof fetch {
    return vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/github/connect/status')) return jsonResponse({ stage: 'failed' }, 401)
      if (url.includes('/api/git/status')) return jsonResponse({}, 401)
      return jsonResponse({ error }, 401)
    })
  }

  it('names the expired token and offers a login', async () => {
    vi.stubGlobal('fetch', stubFailedWorkspace('The session ended — sign in again'))

    renderPendingGuard()

    expect(await screen.findByText('GitLab Token Expired')).toBeTruthy()
    const login = screen.getByRole('link', { name: 'Login' })
    expect(login.getAttribute('href')).toBe('/api/auth/github')
  })

  it('offers no login for a workspace error that a sign-in cannot fix', async () => {
    vi.stubGlobal('fetch', stubFailedWorkspace('Failed to validate workspace'))

    renderPendingGuard()

    expect(await screen.findByText('GitLab Token Expired')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Login' })).toBeNull()
  })
})

describe('connect stage', () => {
  const repositories = [{
    id: 1,
    name: 'Site',
    fullName: 'alice/site',
    defaultBranch: 'main',
    htmlUrl: 'https://github.com/alice/site',
  }]

  function stubConnectFetch(stage = 'cloning'): typeof fetch {
    return vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('/api/github/repos')) return Promise.resolve(jsonResponse(repositories))
      if (url.endsWith('/api/github/connect') && init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ stage: 'queued' }, 202))
      }
      if (url.endsWith('/api/github/connect/status')) {
        return Promise.resolve(jsonResponse({ stage, project: 'alice/site' }))
      }
      throw new Error(`Unexpected fetch to ${url}`)
    })
  }

  async function startConnect(stage = 'cloning') {
    render(createElement(ConnectPage))
    const button = await screen.findByRole('button', { name: /Site/i })
    button.click()
    return screen.findByRole('status', { name: new RegExp(labelFor(stage), 'i') })
  }

  beforeEach(() => setReducedMotion(false))

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    setReducedMotion(false)
  })

  it('shows the cloning stage with a spinner', async () => {
    vi.stubGlobal('fetch', stubConnectFetch())

    const stage = await startConnect()

    expect(stage.textContent).toContain('Cloning the repository')
    const spinner = stage.querySelector('[aria-hidden="true"]')
    expect(spinner).not.toBeNull()
    expect(spinner?.className).toContain('animate-spin')
  })

  it('drops the stage spinner animation when reduced motion is requested', async () => {
    setReducedMotion(true)
    vi.stubGlobal('fetch', stubConnectFetch())

    const stage = await startConnect()

    const spinner = stage.querySelector('[aria-hidden="true"]')
    expect(spinner).not.toBeNull()
    expect(spinner?.className).not.toContain('animate-spin')
    expect(spinner?.className).not.toContain('border-t-transparent')
  })

  it('stops the stage spinner once the job is done', async () => {
    vi.stubGlobal('fetch', stubConnectFetch('done'))

    const stage = await startConnect('done')

    const spinner = stage.querySelector('[aria-hidden="true"]')
    expect(spinner).not.toBeNull()
    expect(spinner?.className).not.toContain('animate-spin')
  })
})

describe('navigation cleanup', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('does not link to deleted pages', () => {
    render(createElement(MobileNav))

    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).not.toContain('/ideas')
    expect(hrefs).not.toContain('/tasks')
    expect(hrefs).toContain('/file-list')
  })

  it('opens the same entries as the desktop menu', () => {
    render(createElement(MobileNav))

    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).toContain('/inbox')
    expect(hrefs).toContain('/skills')
    expect(hrefs).toContain('/projects')
    expect(hrefs).toContain('/file-list')
  })
})
