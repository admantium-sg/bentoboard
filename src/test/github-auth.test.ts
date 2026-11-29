import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { render, screen } from '@testing-library/react'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

import { authStore, fetchGitHubProfile, githubAuthorizeUrl } from '../lib/auth/github'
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
  'BENTOBOARD_MODE',
  'BENTOBOARD_APP_ORIGIN',
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
  'BENTOBOARD_GITLAB_CLIENT_ID',
  'BENTOBOARD_GITLAB_CLIENT_SECRET',
  'BENTOBOARD_STATE_DIR',
  'BENTOBOARD_WORKSPACE_FOLDER',
  'BENTOBOARD_AUTH_USER',
  'BENTOBOARD_AUTH_PASSWORD',
]

let stateDir: string
let store: AuthStore
let savedEnv: Record<string, string | undefined>

function gitlabRequest(path: string, cookie?: string): NextRequest {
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
  process.env.BENTOBOARD_MODE = 'gitlab'
  process.env.BENTOBOARD_APP_ORIGIN = 'https://bentoboard.example'
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
  process.env.BENTOBOARD_GITLAB_CLIENT_ID = 'gitlab-client'
  process.env.BENTOBOARD_GITLAB_CLIENT_SECRET = 'gitlab-secret'
  process.env.BENTOBOARD_STATE_DIR = stateDir
  delete process.env.BENTOBOARD_AUTH_USER
  delete process.env.BENTOBOARD_AUTH_PASSWORD

  store = authStore(loadConfig())
})

beforeEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  process.env.BENTOBOARD_MODE = 'gitlab'
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterAll(async () => {
  const flushConnection: ConnectionRecord = {
    gitlabProjectId: 1,
    projectPath: 'test/flush',
    defaultBranch: 'main',
    repoPath: join(stateDir, 'repo'),
    gitlabToken: 'flush',
  }
  process.env.BENTOBOARD_MODE = 'gitlab'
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
  it('builds an authorize URL with the read:user scope and the supplied state', () => {
    const url = new URL(githubAuthorizeUrl({
      clientId: 'github-client',
      redirectUri: 'https://bentoboard.example/api/auth/github/callback',
      state: 'state-123',
    }))

    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/login/oauth/authorize')
    expect(url.searchParams.get('scope')).toBe('read:user')
    expect(url.searchParams.get('state')).toBe('state-123')
    expect(url.searchParams.get('client_id')).toBe('github-client')
    expect(url.searchParams.get('redirect_uri')).toBe('https://bentoboard.example/api/auth/github/callback')
  })

  it('uses the one-time token only for the profile request and returns no token', async () => {
    const fetchImpl = githubFetchMock()

    const profile = await fetchGitHubProfile({
      code: 'code-1',
      clientId: 'github-client',
      clientSecret: 'github-secret',
      redirectUri: 'https://bentoboard.example/api/auth/github/callback',
      fetchImpl,
    })

    expect(profile).toEqual(expectedProfile)
    expect(JSON.stringify(profile)).not.toContain('ghp_one_time_token')
    const calls = vi.mocked(fetchImpl).mock.calls
    expect(calls).toHaveLength(2)
    expect(String(calls[1][0])).toBe('https://api.github.com/user')
  })
})

describe('GitHub sign-in', () => {
  it('starts sign-in with a state cookie and a GitHub redirect', async () => {
    const response = await authorizeRoute.GET(gitlabRequest('/api/auth/github'))
    const location = new URL(response.headers.get('location') ?? '')

    expect(response.status).toBe(302)
    expect(`${location.origin}${location.pathname}`).toBe('https://github.com/login/oauth/authorize')
    expect(location.searchParams.get('scope')).toBe('read:user')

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

  it('refuses to overwrite a pending GitLab state', async () => {
    const gitlabState = await store.createState()

    const response = await authorizeRoute.GET(
      gitlabRequest('/api/auth/github', `bb_oauth_state=${gitlabState}`)
    )

    expect(response.status).toBe(409)
    expect(response.cookies.get('bb_oauth_state')).toBeUndefined()
    expect(response.headers.get('location')).toBeNull()
    await expect(store.consumeState(gitlabState)).resolves.toBe(true)
  })

  it('marks the state cookie Secure in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')

    const response = await authorizeRoute.GET(gitlabRequest('/api/auth/github'))

    expect(response.cookies.get('bb_oauth_state')?.secure).toBe(true)
  })
})

describe('GitHub callback', () => {
  it('rejects a state that differs from the cookie', async () => {
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()

    const response = await callbackRoute.GET(
      gitlabRequest(`/api/auth/github/callback?code=code-1&state=${state}`, 'bb_oauth_state=other')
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
      gitlabRequest(`/api/auth/github/callback?code=code-1&state=${state}`, `bb_oauth_state=${state}`)
    )

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(vi.mocked(fetchImpl).mock.calls).toHaveLength(0)
  })

  it('clears the state cookie after a failed token exchange', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))
    const state = await store.createState()

    const failed = await callbackRoute.GET(
      gitlabRequest(`/api/auth/github/callback?code=code-1&state=${state}`, `bb_oauth_state=${state}`)
    )

    expect(new URL(failed.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(failed.cookies.get('bb_oauth_state')?.maxAge).toBe(0)

    const retry = await authorizeRoute.GET(gitlabRequest('/api/auth/github'))
    expect(retry.status).toBe(302)
  })

  it('sets a session cookie and redirects to the app for a fresh matching state', async () => {
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()

    const response = await callbackRoute.GET(
      gitlabRequest(`/api/auth/github/callback?code=code-1&state=${state}`, `bb_oauth_state=${state}`)
    )

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/connect')

    const sessionCookie = response.cookies.get('bb_session')
    expect(sessionCookie).toBeDefined()
    if (sessionCookie === undefined) throw new Error('Missing bb_session cookie')
    expect(sessionCookie.httpOnly).toBe(true)
    expect(sessionCookie.sameSite).toBe('lax')
    expect(sessionCookie.path).toBe('/')
    expect(sessionCookie.maxAge).toBe(7 * 24 * 60 * 60)
    await expect(store.userForToken(sessionCookie.value)).resolves.toEqual(expectedProfile)
    expect(JSON.stringify(expectedProfile)).not.toContain('ghp_one_time_token')
  })
})

describe('session routes', () => {
  it('returns 401 from /api/me without a session', async () => {
    const response = await meRoute.GET(gitlabRequest('/api/me'))

    expect(response.status).toBe(401)
  })

  it('returns the profile and connection state from /api/me for a session', async () => {
    await store.upsertUser(expectedProfile)
    const token = await store.createSession(expectedProfile.login)

    const response = await meRoute.GET(gitlabRequest('/api/me', `bb_session=${token}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toMatchObject({ user: expectedProfile, connected: false })
  })

  it('clears the OAuth state cookie on logout', async () => {
    const response = await logoutRoute.POST(gitlabRequest('/api/logout'))

    expect(response.cookies.get('bb_oauth_state')?.maxAge).toBe(0)
  })

  it('deletes the session and clears the cookie on logout', async () => {
    await store.upsertUser(expectedProfile)
    const token = await store.createSession(expectedProfile.login)

    const response = await logoutRoute.POST(gitlabRequest('/api/logout', `bb_session=${token}`))
    const sessionCookie = response.cookies.get('bb_session')

    expect(response.status).toBe(302)
    expect(sessionCookie?.maxAge).toBe(0)
    await expect(store.userForToken(token)).resolves.toBeNull()
  })
})

describe('route guard', () => {
  it('sends a visitor without a session to the landing page in gitlab mode', () => {
    const response = proxy(gitlabRequest('/inbox'))

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/')
  })

  it('admits a visitor with a session cookie in gitlab mode', () => {
    const response = proxy(gitlabRequest('/inbox', 'bb_session=token'))

    expect(response.status).toBe(200)
  })

  it('keeps the landing page and sign-in routes public in gitlab mode', () => {
    expect(proxy(gitlabRequest('/')).status).toBe(200)
    expect(proxy(gitlabRequest('/api/auth/github')).status).toBe(200)
    expect(proxy(gitlabRequest('/api/auth/github/callback?code=1&state=2')).status).toBe(200)
  })

  it('refuses a state-changing request from another origin in gitlab mode', () => {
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

  it('admits a state-changing request from the configured origin in gitlab mode', () => {
    const sameOrigin = new NextRequest('http://localhost/api/logout', {
      method: 'POST',
      headers: { cookie: 'bb_session=token', origin: 'https://bentoboard.example' },
    })

    expect(proxy(sameOrigin).status).toBe(200)
  })

  it('refuses a cross-site write in local mode', () => {
    vi.stubEnv('BENTOBOARD_MODE', 'local')
    vi.stubEnv('BENTOBOARD_WORKSPACE_FOLDER', '/tmp')
    vi.stubEnv('BENTOBOARD_AUTH_USER', 'user')
    vi.stubEnv('BENTOBOARD_AUTH_PASSWORD', 'pass')
    const authorization = `Basic ${Buffer.from('user:pass').toString('base64')}`
    const crossSite = new NextRequest('http://localhost:3333/api/fs/write', {
      method: 'POST',
      headers: { authorization, 'sec-fetch-site': 'cross-site' },
    })
    const cli = new NextRequest('http://localhost:3333/api/fs/write', {
      method: 'POST',
      headers: { authorization },
    })

    expect(proxy(crossSite).status).toBe(403)
    expect(proxy(cli).status).toBe(200)
  })

  it('keeps safe requests from other origins on the state check', () => {
    const callback = new NextRequest('http://localhost/api/auth/github/callback?code=1&state=2', {
      headers: { origin: 'https://evil.example' },
    })

    expect(proxy(callback).status).toBe(200)
  })
})

describe('landing page', () => {
  it('shows the four workspaces and a GitHub sign-in link', () => {
    render(createElement(Landing))

    for (const workspace of ['kanban', 'research', 'inbox', 'drafts']) {
      expect(screen.getByText(workspace)).toBeTruthy()
    }
    expect(screen.getByRole('link', { name: /sign in with github/i }).getAttribute('href')).toBe('/api/auth/github')
  })

  it('renders the landing page at / in gitlab mode', () => {
    render(Home())

    expect(screen.getByRole('link', { name: /sign in with github/i })).toBeTruthy()
  })

  it('keeps the local mode redirect to /inbox', () => {
    process.env.BENTOBOARD_MODE = 'local'
    process.env.BENTOBOARD_WORKSPACE_FOLDER = stateDir

    expect(() => Home()).toThrow()
  })
})
