import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/connect', () => ({
  startConnect: vi.fn(async () => ({ stage: 'cloning' })),
  getConnectStatus: vi.fn(() => ({ stage: 'cloning' })),
  isConnecting: vi.fn(() => false),
}))

import { startConnect, getConnectStatus, isConnecting } from '../lib/git/connect'
import { authStore } from '../lib/auth/github'
import { fetchGitLabToken, gitlabAuthorizeUrl, listGitLabProjects } from '../lib/auth/gitlab'
import { AuthStore, type ConnectionRecord, type UserProfile } from '../lib/auth/session-store'
import { loadConfig } from '../lib/git/config'
import ConnectPage from '../app/(app)/connect/page'
import * as gitlabAuthorizeRoute from '../app/api/auth/gitlab/route'
import * as gitlabCallbackRoute from '../app/api/auth/gitlab/callback/route'
import * as projectsRoute from '../app/api/gitlab/projects/route'
import * as connectRoute from '../app/api/gitlab/connect/route'
import * as statusRoute from '../app/api/gitlab/connect/status/route'
import * as githubCallbackRoute from '../app/api/auth/github/callback/route'
import * as meRoute from '../app/api/me/route'

const GITLAB_URL = 'https://gitlab.example'
const APP_ORIGIN = 'https://bentoboard.example'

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

const projects = [{
  id: 42,
  path_with_namespace: 'alice/site',
  name: 'Alice site',
  default_branch: 'main',
  web_url: `${GITLAB_URL}/alice/site`,
}]

const ENV_KEYS = [
  'BENTOBOARD_MODE',
  'BENTOBOARD_APP_ORIGIN',
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
  'BENTOBOARD_GITLAB_CLIENT_ID',
  'BENTOBOARD_GITLAB_CLIENT_SECRET',
  'BENTOBOARD_GITLAB_URL',
  'BENTOBOARD_STATE_DIR',
  'BENTOBOARD_WORKSPACE_FOLDER',
  'BENTOBOARD_AUTH_USER',
  'BENTOBOARD_AUTH_PASSWORD',
]

let stateDir: string
let store: AuthStore
let savedEnv: Record<string, string | undefined>

function request(path: string, cookie?: string, init?: RequestInit): NextRequest {
  const headers = new Headers(init?.headers)
  if (cookie !== undefined) headers.set('cookie', cookie)
  return new NextRequest(`${APP_ORIGIN}${path}`, {
    method: init?.method,
    body: init?.body,
    headers,
  })
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function pendingConnection(token: string): ConnectionRecord {
  return {
    gitlabProjectId: 0,
    projectPath: '',
    defaultBranch: '',
    repoPath: '',
    gitlabToken: token,
  }
}

async function signedIn(): Promise<string> {
  await store.upsertUser(expectedProfile)
  return store.createSession(expectedProfile.login)
}

function gitlabFetchMock(): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    if (url === `${GITLAB_URL}/oauth/token`) {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      expect(body).toMatchObject({
        grant_type: 'authorization_code',
        code: 'code-1',
        client_id: 'gitlab-client',
        client_secret: 'gitlab-secret',
        redirect_uri: `${APP_ORIGIN}/api/auth/gitlab/callback`,
      })
      return jsonResponse({ access_token: 'gitlab_token_1', token_type: 'bearer' })
    }
    if (url.startsWith(`${GITLAB_URL}/api/v4/projects?`)) {
      expect(url).toBe(`${GITLAB_URL}/api/v4/projects?per_page=100&page=1`)
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer gitlab_token_1' })
      return jsonResponse(projects)
    }
    throw new Error(`Unexpected fetch to ${url}`)
  })
}

function githubFetchMock(): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    if (url === 'https://github.com/login/oauth/access_token') {
      return jsonResponse({ access_token: 'ghp_one_time_token' })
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

  stateDir = await mkdtemp(join(tmpdir(), 'bentoboard-gitlab-auth-'))
  process.env.BENTOBOARD_MODE = 'gitlab'
  process.env.BENTOBOARD_APP_ORIGIN = APP_ORIGIN
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
  process.env.BENTOBOARD_GITLAB_CLIENT_ID = 'gitlab-client'
  process.env.BENTOBOARD_GITLAB_CLIENT_SECRET = 'gitlab-secret'
  process.env.BENTOBOARD_GITLAB_URL = GITLAB_URL
  process.env.BENTOBOARD_STATE_DIR = stateDir
  delete process.env.BENTOBOARD_AUTH_USER
  delete process.env.BENTOBOARD_AUTH_PASSWORD

  store = authStore(loadConfig())
})

beforeEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(startConnect).mockClear()
  vi.mocked(getConnectStatus).mockClear()
  vi.mocked(isConnecting).mockClear()
  process.env.BENTOBOARD_MODE = 'gitlab'
})

afterEach(() => {
  vi.unstubAllGlobals()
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
  await store.saveConnection('shared-store', flushConnection)

  for (const key of ENV_KEYS) {
    const value = savedEnv[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  await rm(stateDir, { recursive: true, force: true })
})

describe('GitLab OAuth helpers', () => {
  it('builds an authorize URL with exactly the three smallest scopes', () => {
    const url = gitlabAuthorizeUrl({
      baseUrl: GITLAB_URL,
      clientId: 'gitlab-client',
      redirectUri: `${APP_ORIGIN}/api/auth/gitlab/callback`,
      state: 'state-123',
    })

    expect(url).toContain('scope=read_api%20read_repository%20write_repository')
    const parsed = new URL(url)
    expect(`${parsed.origin}${parsed.pathname}`).toBe(`${GITLAB_URL}/oauth/authorize`)
    expect(parsed.searchParams.get('scope')?.split(' ')).not.toContain('api')
    expect(parsed.searchParams.get('state')).toBe('state-123')
    expect(parsed.searchParams.get('client_id')).toBe('gitlab-client')
    expect(parsed.searchParams.get('redirect_uri')).toBe(`${APP_ORIGIN}/api/auth/gitlab/callback`)
  })

  it('exchanges the code at the token endpoint and returns only the token', async () => {
    const fetchImpl = gitlabFetchMock()

    const token = await fetchGitLabToken({
      code: 'code-1',
      clientId: 'gitlab-client',
      clientSecret: 'gitlab-secret',
      redirectUri: `${APP_ORIGIN}/api/auth/gitlab/callback`,
      baseUrl: GITLAB_URL,
      fetchImpl,
    })

    expect(token).toBe('gitlab_token_1')
    expect(String(vi.mocked(fetchImpl).mock.calls[0][0])).toBe(`${GITLAB_URL}/oauth/token`)
  })

  it('lists projects from the GitLab API with a bearer token', async () => {
    const fetchImpl = gitlabFetchMock()

    const listed = await listGitLabProjects({
      token: 'gitlab_token_1',
      baseUrl: GITLAB_URL,
      fetchImpl,
    })

    expect(listed).toEqual(projects)
    const calls = vi.mocked(fetchImpl).mock.calls
    expect(calls).toHaveLength(1)
    expect(String(calls[0][0])).toBe(`${GITLAB_URL}/api/v4/projects?per_page=100&page=1`)
    expect(calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer gitlab_token_1' })
  })

  it('follows GitLab project pagination to find a project on page two', async () => {
    const fetchImpl: typeof fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('page=1')) {
        return new Response(JSON.stringify([projects[0]]), {
          status: 200,
          headers: { 'content-type': 'application/json', 'x-next-page': '2' },
        })
      }
      if (url.endsWith('page=2')) {
        const second = { ...projects[0], id: 43, path_with_namespace: 'alice/second', name: 'Second' }
        return new Response(JSON.stringify([second]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      throw new Error(`Unexpected URL ${url}`)
    })

    const listed = await listGitLabProjects({
      token: 'gitlab_token_1',
      baseUrl: GITLAB_URL,
      fetchImpl,
    })

    expect(listed.map((project) => project.id)).toEqual([42, 43])
    expect(String(vi.mocked(fetchImpl).mock.calls[1][0])).toBe(`${GITLAB_URL}/api/v4/projects?per_page=100&page=2`)
  })
})

describe('GitLab authorization routes', () => {
  it('redirects to GitLab with a state cookie and the smallest scope', async () => {
    const response = await gitlabAuthorizeRoute.GET(request('/api/auth/gitlab'))

    expect(response.status).toBe(302)
    const location = new URL(response.headers.get('location') ?? '')
    expect(`${location.origin}${location.pathname}`).toBe(`${GITLAB_URL}/oauth/authorize`)
    expect(location.searchParams.get('scope')).toBe('read_api read_repository write_repository')

    const stateCookie = response.cookies.get('bb_oauth_state')
    expect(stateCookie).toBeDefined()
    if (stateCookie === undefined) throw new Error('Missing bb_oauth_state cookie')
    expect(location.searchParams.get('state')).toBe(stateCookie.value)
    expect(stateCookie.maxAge).toBe(10 * 60)
    await expect(store.consumeState(stateCookie.value)).resolves.toBe(true)
  })

  it('refuses to overwrite a pending GitHub state, which still completes sign-in', async () => {
    const githubState = await store.createState()
    const fetchImpl = githubFetchMock()
    vi.stubGlobal('fetch', fetchImpl)

    const response = await gitlabAuthorizeRoute.GET(
      request('/api/auth/gitlab', `bb_oauth_state=${githubState}`)
    )

    expect(response.status).toBe(409)
    expect(response.cookies.get('bb_oauth_state')).toBeUndefined()
    expect(response.headers.get('location')).toBeNull()

    const callback = await githubCallbackRoute.GET(request(
      `/api/auth/github/callback?code=code-1&state=${githubState}`,
      `bb_oauth_state=${githubState}`
    ))
    expect(callback.status).toBe(302)
    expect(new URL(callback.headers.get('location') ?? '').pathname).toBe('/connect')
    expect(callback.cookies.get('bb_session')).toBeDefined()
    expect(callback.cookies.get('bb_oauth_state')?.maxAge).toBe(0)
  })

  it('rejects an invalid OAuth state without calling GitLab or storing a token', async () => {
    const fetchImpl = gitlabFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()
    const session = await signedIn()

    const response = await gitlabCallbackRoute.GET(request(
      `/api/auth/gitlab/callback?code=code-1&state=other`,
      `bb_oauth_state=${state}; bb_session=${session}`
    ))

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/')
    expect(new URL(response.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(vi.mocked(fetchImpl).mock.calls).toHaveLength(0)
    await expect(store.getConnection(expectedProfile.login)).resolves.toBeNull()
  })

  it('clears the state cookie when the OAuth state does not match', async () => {
    const state = await store.createState()
    const session = await signedIn()

    const response = await gitlabCallbackRoute.GET(request(
      `/api/auth/gitlab/callback?code=code-1&state=other`,
      `bb_oauth_state=${state}; bb_session=${session}`
    ))

    expect(response.cookies.get('bb_oauth_state')?.maxAge).toBe(0)
  })

  it('clears the state cookie when the GitLab token exchange fails', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
      expect(String(input)).toBe(`${GITLAB_URL}/oauth/token`)
      return jsonResponse({ error: 'temporarily_unavailable' }, 503)
    })
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()
    const session = await signedIn()

    const response = await gitlabCallbackRoute.GET(request(
      `/api/auth/gitlab/callback?code=code-1&state=${state}`,
      `bb_oauth_state=${state}; bb_session=${session}`
    ))

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(response.cookies.get('bb_oauth_state')?.maxAge).toBe(0)
    await expect(store.getConnection(expectedProfile.login)).resolves.toBeNull()
  })

  it('clears the state cookie when the state was already consumed', async () => {
    const state = await store.createState()
    const session = await signedIn()
    await expect(store.consumeState(state)).resolves.toBe(true)

    const response = await gitlabCallbackRoute.GET(request(
      `/api/auth/gitlab/callback?code=code-1&state=${state}`,
      `bb_oauth_state=${state}; bb_session=${session}`
    ))

    expect(response.status).toBe(302)
    expect(new URL(response.headers.get('location') ?? '').search).toBe('?auth=error')
    expect(response.cookies.get('bb_oauth_state')?.maxAge).toBe(0)
  })

  it('stores the encrypted token only for a signed-in user', async () => {
    const fetchImpl = gitlabFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const state = await store.createState()

    const refused = await gitlabCallbackRoute.GET(request(
      `/api/auth/gitlab/callback?code=code-1&state=${state}`,
      `bb_oauth_state=${state}`
    ))
    expect(refused.status).toBe(302)
    expect(new URL(refused.headers.get('location') ?? '').search).toBe('?auth=error')
    await expect(store.getConnection(expectedProfile.login)).resolves.toBeNull()

    const session = await signedIn()
    const accepted = await gitlabCallbackRoute.GET(request(
      `/api/auth/gitlab/callback?code=code-1&state=${state}`,
      `bb_oauth_state=${state}; bb_session=${session}`
    ))

    expect(accepted.status).toBe(302)
    expect(new URL(accepted.headers.get('location') ?? '').pathname).toBe('/connect')
    expect(accepted.cookies.get('bb_oauth_state')?.maxAge).toBe(0)
    await expect(store.getConnection(expectedProfile.login)).resolves.toMatchObject({
      gitlabToken: 'gitlab_token_1',
    })
    expect(vi.mocked(fetchImpl).mock.calls).toHaveLength(1)
  })

  it('preserves the chosen project when a GitLab token is refreshed', async () => {
    vi.stubGlobal('fetch', gitlabFetchMock())
    const existing: ConnectionRecord = {
      gitlabProjectId: 42,
      projectPath: 'alice/site',
      defaultBranch: 'main',
      repoPath: join(stateDir, 'users', 'alice', 'repo'),
      gitlabToken: 'old-token',
    }
    await store.saveConnection(expectedProfile.login, existing)
    const session = await signedIn()
    const state = await store.createState()

    const response = await gitlabCallbackRoute.GET(request(
      `/api/auth/gitlab/callback?code=code-1&state=${state}`,
      `bb_oauth_state=${state}; bb_session=${session}`
    ))

    expect(response.status).toBe(302)
    await expect(store.getConnection(expectedProfile.login)).resolves.toEqual({
      ...existing,
      gitlabToken: 'gitlab_token_1',
    })
  })
})

describe('GitLab project routes', () => {
  it('returns 401 from /api/gitlab/projects without a session', async () => {
    const response = await projectsRoute.GET(request('/api/gitlab/projects'))

    expect(response.status).toBe(401)
  })

  it('returns the GitLab projects for a signed-in user with a token', async () => {
    const fetchImpl = gitlabFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection('gitlab_token_1'))

    const response = await projectsRoute.GET(request('/api/gitlab/projects', `bb_session=${session}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual(projects)
    expect(String(vi.mocked(fetchImpl).mock.calls[0][0])).toBe(`${GITLAB_URL}/api/v4/projects?per_page=100&page=1`)
  })

  it('starts a connection only for a project the token can list', async () => {
    const fetchImpl = gitlabFetchMock()
    vi.stubGlobal('fetch', fetchImpl)
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection('gitlab_token_1'))

    const refused = await connectRoute.POST(request('/api/gitlab/connect', `bb_session=${session}`, {
      method: 'POST',
      body: JSON.stringify({ projectId: 7 }),
    }))
    expect(refused.status).toBe(404)

    const accepted = await connectRoute.POST(request('/api/gitlab/connect', `bb_session=${session}`, {
      method: 'POST',
      body: JSON.stringify({ projectId: 42 }),
    }))
    const body: unknown = await accepted.json()

    expect(accepted.status).toBe(202)
    expect(body).toEqual({ stage: 'cloning' })
    expect(vi.mocked(startConnect).mock.calls[0][0]).toEqual({
      login: 'alice',
      projectId: 42,
      projectPath: 'alice/site',
      defaultBranch: 'main',
      token: 'gitlab_token_1',
      stateDir,
      gitlabUrl: GITLAB_URL,
    })
    expect(vi.mocked(startConnect).mock.calls[0][1]).toBeInstanceOf(AuthStore)
  })

  it('refuses a second connect while one is running', async () => {
    vi.mocked(isConnecting).mockReturnValueOnce(true)
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection('gitlab_token_1'))

    const response = await connectRoute.POST(request('/api/gitlab/connect', `bb_session=${session}`, {
      method: 'POST',
      body: JSON.stringify({ projectId: 42 }),
    }))

    expect(response.status).toBe(409)
    expect(vi.mocked(startConnect)).not.toHaveBeenCalled()
  })

  it('does not report a connection until a project is picked', async () => {
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection('gitlab_token_1'))

    const response = await meRoute.GET(request('/api/me', `bb_session=${session}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toMatchObject({ connected: false })
  })

  it('reports the connect stage to a signed-in user', async () => {
    const session = await signedIn()

    const unsigned = await statusRoute.GET(request('/api/gitlab/connect/status'))
    expect(unsigned.status).toBe(401)

    const response = await statusRoute.GET(request('/api/gitlab/connect/status', `bb_session=${session}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ stage: 'cloning' })
    expect(vi.mocked(getConnectStatus)).toHaveBeenCalledWith('alice')
  })
})

describe('connect page', () => {
  it('shows a spinner, lists projects, and polls until the job is done', async () => {
    let statusCalls = 0
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('/api/gitlab/projects')) return jsonResponse(projects)
      if (url.endsWith('/api/gitlab/connect') && init?.method === 'POST') {
        return jsonResponse({ stage: 'queued' }, 202)
      }
      if (url.endsWith('/api/gitlab/connect/status')) {
        statusCalls += 1
        return jsonResponse({ stage: statusCalls === 1 ? 'queued' : 'done' })
      }
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchImpl)

    render(createElement(ConnectPage))
    expect(screen.getByRole('status').textContent).toMatch(/loading projects/i)

    const button = await screen.findByRole('button', { name: /Alice site/ })
    expect(button.textContent).toContain('alice/site')

    button.click()

    await waitFor(() => expect(screen.getByText(/done/i)).toBeTruthy(), { timeout: 3000 })
    const urls = vi.mocked(fetchImpl).mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/gitlab/connect')
    expect(urls.filter((url) => url.endsWith('/api/gitlab/connect/status')).length).toBeGreaterThan(1)
  })

  it('offers a retry after a failed connect request', async () => {
    let postCalls = 0
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('/api/gitlab/projects')) return jsonResponse(projects)
      if (url.endsWith('/api/gitlab/connect') && init?.method === 'POST') {
        postCalls += 1
        return postCalls === 1 ? jsonResponse({ error: 'boom' }, 500) : jsonResponse({ stage: 'queued' }, 202)
      }
      if (url.endsWith('/api/gitlab/connect/status')) return jsonResponse({ stage: 'queued' })
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchImpl)

    render(createElement(ConnectPage))
    const button = await screen.findByRole('button', { name: /Alice site/ })
    button.click()

    const retry = await screen.findByRole('button', { name: /retry/i })
    retry.click()

    await waitFor(() => expect(postCalls).toBe(2))
  })
})
