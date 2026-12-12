import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

const reloadToStartPage = vi.hoisted(() => vi.fn())

vi.mock('../lib/reload', () => ({
  reloadToStartPage,
  reloadToWorkspace: vi.fn(),
}))

import { authStore, exchangeGitHubCode, githubAuthorizeUrl } from '../lib/auth/github'
import { AuthStore, type ConnectionRecord, type UserProfile } from '../lib/auth/session-store'
import { loadConfig } from '../lib/git/config'
import { proxy } from '../proxy'
import { Landing } from '../components/layout/Landing'
import Home from '../app/page'
import * as authorizeRoute from '../app/api/auth/github/route'
import * as callbackRoute from '../app/api/auth/github/callback/route'
import * as meRoute from '../app/api/me/route'
import * as logoutRoute from '../app/api/logout/route'

const githubUser = {
  id: 4242,
  login: 'alice',
  name: 'Alice Example',
  avatar_url: 'https://avatars.example/alice.png',
}

const expectedProfile: UserProfile = {
  id: '4242',
  login: 'alice',
  name: 'Alice Example',
  avatarUrl: 'https://avatars.example/alice.png',
}

const ENV_KEYS = [
  'BENTOBOARD_APP_ORIGIN',
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
  'BENTOBOARD_STATE_DIR',
]

let stateDir: string
let store: AuthStore
let savedEnv: Record<string, string | undefined>

function githubRequest(path: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost${path}`, cookie === undefined ? {} : { headers: { cookie } })
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function githubFetchMock(): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    if (url === 'https://github.com/login/oauth/access_token') {
      expect(JSON.parse(String(init?.body))).toMatchObject({ code: 'code-1' })
      return jsonResponse({ access_token: 'ghp_one_time_token', token_type: 'bearer' })
    }
    if (url === 'https://api.github.com/user') {
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer ghp_one_time_token' })
      return jsonResponse(githubUser)
    }
    throw new Error(`Unexpected fetch to ${url}`)
  })
}

beforeAll(async () => {
  savedEnv = {}
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key]

  stateDir = await mkdtemp(join(tmpdir(), 'bentoboard-github-auth-'))
  process.env.BENTOBOARD_APP_ORIGIN = 'https://bentoboard.example'
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
  process.env.BENTOBOARD_STATE_DIR = stateDir

  store = authStore(loadConfig())
})

beforeEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterAll(async () => {
  const flushConnection: ConnectionRecord = {
    githubRepoId: 1,
    repoFullName: 'test/flush',
    defaultBranch: 'main',
    repoPath: join(stateDir, 'repo'),
    githubToken: 'flush',
  }
  await store.saveConnection('test-store', flushConnection)
  await authStore(loadConfig()).saveConnection('shared-store', flushConnection)

  for (const key of ENV_KEYS) {
    const value = savedEnv[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  await rm(stateDir, { recursive: true, force: true })
})

describe('GitHub OAuth helper', () => {
  it('builds an authorize URL with the repo and read:user scopes and the supplied state', () => {
    const url = new URL(githubAuthorizeUrl({
      clientId: 'github-client',
      redirectUri: 'https://bentoboard.example/api/auth/github/callback',
      state: 'state-123',
    }))

    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/login/oauth/authorize')
    expect(url.searchParams.get('scope')).toBe('repo read:user')
    expect(url.searchParams.get('state')).toBe('state-123')
    expect(url.searchParams.get('client_id')).toBe('github-client')
    expect(url.searchParams.get('redirect_uri')).toBe('https://bentoboard.example/api/auth/github/callback')
  })

  it('returns the one-time token and profile for storage', async () => {
    const fetchImpl = githubFetchMock()

    const identity = await exchangeGitHubCode({
      code: 'code-1',
      clientId: 'github-client',
      clientSecret: 'github-secret',
      redirectUri: 'https://bentoboard.example/api/auth/github/callback',
      fetchImpl,
    })

    expect(identity.profile).toEqual(expectedProfile)
    expect(identity.token).toBe('ghp_one_time_token')
    const calls = vi.mocked(fetchImpl).mock.calls
    expect(calls).toHaveLength(2)
    expect(String(calls[1][0])).toBe('https://api.github.com/user')
  })
})

describe('GitHub sign-in', () => {
  it('starts sign-in with a state cookie and a GitHub redirect', async () => {
    const response = await authorizeRoute.GET(githubRequest('/api/auth/github'))
    const location = new URL(response.headers.get('location') ?? '')

    expect(response.status).toBe(302)
    expect(`${location.origin}${location.pathname}`).toBe('https://github.com/login/oauth/authorize')
    expect(location.searchParams.get('scope')).toBe('repo read:user')

    const stateCookie = response.cookies.get('bb_oauth_state')
    expect(stateCookie).toBeDefined()
    if (stateCookie === undefined) throw new Error('Missing bb_oauth_state cookie')
    expect(location.searchParams.get('state')).toBe(stateCookie.value)
    expect(stateCookie.httpOnly).toBe(true)
    expect(stateCookie.sameSite).toBe('lax')
    expect(stateCookie.path).toBe('/')
    expect(stateCookie.maxAge).toBe(10 * 60)
    await expect(store.consumeState(stateCookie.value)).resolves.toBe(true)
  })

  it('offers a restart while a sign-in is pending', async () => {
    const githubState = await store.createState()

    const response = await authorizeRoute.GET(
      githubRequest('/api/auth/github', `bb_oauth_state=${githubState}`)
    )

    // A page, not a raw JSON error: the browser has something to show.
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    const html = await response.text()
    expect(html).toContain('Restart sign-in')
    expect(html).toContain('/api/auth/github?restart=1')
    // The sign-in that is in flight is not overwritten.
    expect(response.cookies.get('bb_oauth_state')).toBeUndefined()
    expect(response.headers.get('location')).toBeNull()
    await expect(store.consumeState(githubState)).resolves.toBe(true)
  })

  it('restarts the sign-in on request and drops the old state', async () => {
    const githubState = await store.createState()

    const response = await authorizeRoute.GET(
      githubRequest('/api/auth/github?restart=1', `bb_oauth_state=${githubState}`)
    )

    expect(response.status).toBe(302)
    const stateCookie = response.cookies.get('bb_oauth_state')
    expect(stateCookie).toBeDefined()
    if (stateCookie === undefined) throw new Error('Missing bb_oauth_state cookie')
    expect(stateCookie.value).not.toBe(githubState)
    // The old state is gone: the callback of the abandoned attempt fails.
    await expect(store.consumeState(githubState)).resolves.toBe(false)
    await expect(store.consumeState(stateCookie.value)).resolves.toBe(true)
  })

  it('starts a fresh sign-in when the state cookie is stale', async () => {
    // A cookie that outlived its sign-in: the state is unknown.
    const response = await authorizeRoute.GET(
      githubRequest('/api/auth/github', 'bb_oauth_state=a-state-that-is-not-stored')
    )

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toContain('https://github.com/login/oauth/authorize')
    const stateCookie = response.cookies.get('bb_oauth_state')
    expect(stateCookie).toBeDefined()
    if (stateCookie === undefined) throw new Error('Missing bb_oauth_state cookie')
    expect(stateCookie.value).not.toBe('a-state-that-is-not-stored')
    await expect(store.consumeState(stateCookie.value)).resolves.toBe(true)
  })

  it('marks the state cookie Secure in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')

    const response = await authorizeRoute.GET(githubRequest('/api/auth/github'))

    expect(response.cookies.get('bb_oauth_state')?.secure).toBe(true)
  })
})

describe('GitHub callback', () => {
  it('rejects a state that differs from the cookie', async () => {
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()

    const response = await callbackRoute.GET(
      githubRequest(`/api/auth/github/callback?code=code-1&state=${state}`, 'bb_oauth_state=other')
    )

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/')
    expect(new URL(response.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(vi.mocked(fetchImpl).mock.calls).toHaveLength(0)
    await expect(store.consumeState(state)).resolves.toBe(true)
  })

  it('rejects a state that was already consumed', async () => {
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()
    await expect(store.consumeState(state)).resolves.toBe(true)

    const response = await callbackRoute.GET(
      githubRequest(`/api/auth/github/callback?code=code-1&state=${state}`, `bb_oauth_state=${state}`)
    )

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(vi.mocked(fetchImpl).mock.calls).toHaveLength(0)
  })

  it('rejects the callback of an abandoned sign-in', async () => {
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const abandoned = await store.createState()

    // The user restarts the sign-in: the old state is dropped.
    const restart = await authorizeRoute.GET(
      githubRequest('/api/auth/github?restart=1', `bb_oauth_state=${abandoned}`)
    )
    const stateCookie = restart.cookies.get('bb_oauth_state')
    if (stateCookie === undefined) throw new Error('Missing bb_oauth_state cookie')

    // The callback of the abandoned attempt arrives with the old state.
    const response = await callbackRoute.GET(
      githubRequest(
        `/api/auth/github/callback?code=code-1&state=${abandoned}`,
        `bb_oauth_state=${abandoned}`
      )
    )

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').search).toBe('?auth=error')
    // No session was created and GitHub was never asked for a token.
    expect(vi.mocked(fetchImpl).mock.calls).toHaveLength(0)
    expect(response.cookies.get('bb_session')).toBeUndefined()
  })

  it('clears the state cookie after a failed token exchange', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))
    const state = await store.createState()

    const failed = await callbackRoute.GET(
      githubRequest(`/api/auth/github/callback?code=code-1&state=${state}`, `bb_oauth_state=${state}`)
    )

    expect(new URL(failed.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(failed.cookies.get('bb_oauth_state')?.maxAge).toBe(0)

    const retry = await authorizeRoute.GET(githubRequest('/api/auth/github'))
    expect(retry.status).toBe(302)
  })

  it('redirects to the configured origin, not the internal request host', async () => {
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()
    const internal = new NextRequest(
      `http://0.0.0.0:3000/api/auth/github/callback?code=code-1&state=${state}`,
      { headers: { cookie: `bb_oauth_state=${state}` } }
    )

    const response = await callbackRoute.GET(internal)
    const location = new URL(response.headers.get('location') ?? '')

    expect(location.origin).toBe('https://bentoboard.example')
    expect(location.pathname).toBe('/connect')
  })

  it('sets a session cookie and redirects to the app for a fresh matching state', async () => {
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()

    const response = await callbackRoute.GET(
      githubRequest(`/api/auth/github/callback?code=code-1&state=${state}`, `bb_oauth_state=${state}`)
    )

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/connect')

    const sessionCookie = response.cookies.get('bb_session')
    expect(sessionCookie).toBeDefined()
    if (sessionCookie === undefined) throw new Error('Missing bb_session cookie')
    expect(sessionCookie.httpOnly).toBe(true)
    expect(sessionCookie.sameSite).toBe('strict')
    expect(sessionCookie.path).toBe('/')
    expect(sessionCookie.maxAge).toBe(8 * 60 * 60)
    await expect(store.userForToken(sessionCookie.value)).resolves.toEqual(expectedProfile)
    expect(JSON.stringify(expectedProfile)).not.toContain('ghp_one_time_token')
  })

  it('redirects into the workspace when the login already has a connection', async () => {
    vi.stubGlobal('fetch', githubFetchMock())
    const state = await store.createState()
    await store.saveConnection('alice', {
      githubRepoId: 1,
      repoFullName: 'alice/site',
      defaultBranch: 'main',
      repoPath: join(stateDir, 'users', 'alice', 'repo'),
      githubToken: 'ghp_one_time_token',
    })

    try {
      const response = await callbackRoute.GET(
        githubRequest(`/api/auth/github/callback?code=code-1&state=${state}`, `bb_oauth_state=${state}`)
      )

      expect(response.status).toBe(302)
      // The connection is there: the workspace is the place to go, not the connect page.
      expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/inbox')
    } finally {
      await store.deleteConnection('alice')
    }
  })
})

describe('session routes', () => {
  it('returns 401 from /api/me without a session', async () => {
    const response = await meRoute.GET(githubRequest('/api/me'))

    expect(response.status).toBe(401)
  })

  it('returns the profile and connection state from /api/me for a session', async () => {
    await store.upsertUser(expectedProfile)
    const token = await store.createSession(expectedProfile.login)

    const response = await meRoute.GET(githubRequest('/api/me', `bb_session=${token}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toMatchObject({ user: expectedProfile, connected: false })
  })

  it('redirects logout to the configured origin', async () => {
    const response = await logoutRoute.POST(new NextRequest('http://0.0.0.0:3000/api/logout', {
      method: 'POST',
    }))

    expect(new URL(response.headers.get('location') ?? '').origin).toBe('https://bentoboard.example')
  })

  it('clears the OAuth state cookie on logout', async () => {
    const response = await logoutRoute.POST(githubRequest('/api/logout'))

    expect(response.cookies.get('bb_oauth_state')?.maxAge).toBe(0)
  })

  it('deletes every session of the login and clears the cookie on logout', async () => {
    await store.upsertUser(expectedProfile)
    // A session that is not bound to a sign-in — the sessions of an earlier version
    // of the app. They are not rotated, and the logout has to end them too.
    await store.setGitHubToken(expectedProfile.login, 'gh-token', { id: null })
    const token = await store.createSession(expectedProfile.login)
    const other = await store.createSession(expectedProfile.login)

    const response = await logoutRoute.POST(githubRequest('/api/logout', `bb_session=${token}`))
    const sessionCookie = response.cookies.get('bb_session')

    expect(response.status).toBe(302)
    expect(sessionCookie?.maxAge).toBe(0)
    await expect(store.userForToken(token)).resolves.toBeNull()
    // The logout works everywhere: the other session of the login is gone too.
    await expect(store.userForToken(other)).resolves.toBeNull()
  })
})

describe('route guard', () => {
  it('sends an unauthenticated visitor to the configured origin', () => {
    const response = proxy(new NextRequest('http://0.0.0.0:3000/inbox'))

    expect(new URL(response.headers.get('location') ?? '').origin).toBe('https://bentoboard.example')
  })

  it('sends a visitor without a session to the landing page in github mode', () => {
    const response = proxy(githubRequest('/inbox'))

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/')
  })

  it('admits a visitor with a session cookie in github mode', () => {
    const response = proxy(githubRequest('/inbox', 'bb_session=token'))

    expect(response.status).toBe(200)
  })

  it('keeps the landing page and sign-in routes public in github mode', () => {
    expect(proxy(githubRequest('/')).status).toBe(200)
    expect(proxy(githubRequest('/api/auth/github')).status).toBe(200)
    expect(proxy(githubRequest('/api/auth/github/callback?code=1&state=2')).status).toBe(200)
  })

  it('refuses a state-changing request from another origin in github mode', () => {
    const crossOrigin = new NextRequest('http://localhost/api/logout', {
      method: 'POST',
      headers: { cookie: 'bb_session=token', origin: 'https://evil.example' },
    })
    const write = new NextRequest('http://localhost/api/fs/write', {
      method: 'POST',
      headers: { cookie: 'bb_session=token', origin: 'https://evil.example' },
    })

    expect(proxy(crossOrigin).status).toBe(403)
    expect(proxy(write).status).toBe(403)
  })

  it('refuses a cross-site state-changing request even with a matching origin', () => {
    const crossSite = new NextRequest('http://localhost/api/logout', {
      method: 'POST',
      headers: {
        cookie: 'bb_session=token',
        origin: 'https://bentoboard.example',
        'sec-fetch-site': 'cross-site',
      },
    })

    expect(proxy(crossSite).status).toBe(403)
  })

  it('admits a state-changing request without origin headers from a CLI client', () => {
    const cli = new NextRequest('http://localhost/api/logout', {
      method: 'POST',
      headers: { cookie: 'bb_session=token' },
    })

    expect(proxy(cli).status).toBe(200)
  })

  it('admits a state-changing request from the configured origin in github mode', () => {
    const sameOrigin = new NextRequest('http://localhost/api/logout', {
      method: 'POST',
      headers: { cookie: 'bb_session=token', origin: 'https://bentoboard.example' },
    })

    expect(proxy(sameOrigin).status).toBe(200)
  })

  it('keeps safe requests from other origins on the state check', () => {
    const callback = new NextRequest('http://localhost/api/auth/github/callback?code=1&state=2', {
      headers: { origin: 'https://evil.example' },
    })

    expect(proxy(callback).status).toBe(200)
  })
})

describe('landing page', () => {
  /** The start page asks `/api/me` first: only a 401 shows the sign-in button. */
  function stubSession(status: number, body: unknown = { error: 'Unauthorized' }): void {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/me')) {
        return new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        })
      }
      throw new Error(`Unexpected fetch to ${url}`)
    }))
  }

  it('shows the four workspaces and a GitHub sign-in link', async () => {
    stubSession(401)
    render(createElement(Landing))

    for (const workspace of ['projects', 'research', 'inbox']) {
      expect(screen.getByText(workspace)).toBeTruthy()
    }
    const link = await screen.findByRole('link', { name: /sign in with github/i })
    expect(link.getAttribute('href')).toBe('/api/auth/github')
  })

  it('shows a preview of the app below the sign-in link', async () => {
    stubSession(401)
    render(createElement(Landing))

    const preview = screen.getByAltText(/the projects view with the sidebar/)
    expect(preview.getAttribute('src')).toBe('/app-preview.png')
    // The preview sits between the sign-in link and the workspaces.
    const link = await screen.findByRole('link', { name: /sign in with github/i })
    const workspaces = screen.getByText('Four workspaces')
    expect(link.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(preview.compareDocumentPosition(workspaces) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders the landing page at / in github mode', async () => {
    stubSession(401)
    render(Home())

    expect(await screen.findByRole('link', { name: /sign in with github/i })).toBeTruthy()
  })

  it('does not show the sign-in button while the session is checked', () => {
    stubSession(401)
    render(createElement(Landing))

    // The answer is still on its way: no sign-in button, no false "logged out".
    expect(screen.queryByRole('link', { name: /sign in with github/i })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Checking the session')
  })

  it('shows the workspace entry for a live session instead of the sign-in button', async () => {
    stubSession(200, { user: { id: '4242', login: 'alice', name: 'Alice Example' }, connected: true })
    render(createElement(Landing))

    expect(await screen.findByRole('link', { name: /open the workspace/i })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /sign in with github/i })).toBeNull()
    expect(screen.getByText(/Signed in as Alice Example/i)).toBeTruthy()
  })

  it('logs out over the existing endpoint and clears the cookie', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/api/me')) {
        return new Response(JSON.stringify({ user: { login: 'alice' }, connected: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.endsWith('/api/logout')) {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      throw new Error(`Unexpected fetch to ${url}`)
    }))
    render(createElement(Landing))

    const button = await screen.findByRole('button', { name: /log out/i })
    button.click()

    const logout = await waitFor(() => {
      const call = calls.find((entry) => entry.url.endsWith('/api/logout'))
      expect(call).toBeTruthy()
      return call as { url: string; init?: RequestInit }
    })
    expect(logout.init?.method).toBe('POST')
    // The browser goes back to the start page, where the session is gone.
    await waitFor(() => expect(reloadToStartPage).toHaveBeenCalled())
  })

})
