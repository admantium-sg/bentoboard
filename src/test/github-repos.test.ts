import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/connect', () => ({
  startConnect: vi.fn(async () => ({ stage: 'cloning' })),
  getConnectStatus: vi.fn(() => ({ stage: 'cloning' })),
  isConnecting: vi.fn(() => false),
}))
vi.mock('../lib/reload', () => ({ reloadToStartPage: vi.fn() }))

import { startConnect, getConnectStatus, isConnecting } from '../lib/git/connect'
import { authStore } from '../lib/auth/github'
import { AuthStore, type ConnectionRecord, type UserProfile } from '../lib/auth/session-store'
import { loadConfig } from '../lib/git/config'
import { listGitHubRepositories } from '../lib/github/repos'
import ConnectPage from '../app/(app)/connect/page'
import * as reposRoute from '../app/api/github/repos/route'
import * as connectRoute from '../app/api/github/connect/route'
import * as statusRoute from '../app/api/github/connect/status/route'
import * as meRoute from '../app/api/me/route'

const GITHUB_URL = 'https://api.github.example'
const APP_ORIGIN = 'https://bentoboard.example'
const TOKEN = 'ghp_repository_token'

const expectedProfile: UserProfile = {
  id: '4242',
  login: 'alice',
  name: 'Alice Example',
  avatarUrl: 'https://avatars.example/alice.png',
}

const repository = {
  id: 42,
  full_name: 'alice/site',
  name: 'Site',
  default_branch: 'main',
  html_url: 'https://github.com/alice/site',
}

let stateDir: string
let savedEnv: Record<string, string | undefined>
let store: AuthStore

function request(
  path: string,
  cookie?: string,
  init?: ConstructorParameters<typeof NextRequest>[1]
): NextRequest {
  const headers = new Headers(init?.headers ?? undefined)
  if (cookie !== undefined) headers.set('cookie', cookie)
  return new NextRequest(`http://localhost${path}`, { ...init, headers })
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function pendingConnection(): ConnectionRecord {
  return {
    githubRepoId: 0,
    repoFullName: '',
    defaultBranch: '',
    repoPath: '',
    githubToken: TOKEN,
  }
}

async function signedIn(): Promise<string> {
  await store.upsertUser(expectedProfile)
  return store.createSession(expectedProfile.login)
}

beforeAll(async () => {
  savedEnv = {}
  const keys = [
    'BENTOBOARD_APP_ORIGIN', 'BENTOBOARD_GITHUB_CLIENT_ID',
    'BENTOBOARD_GITHUB_CLIENT_SECRET', 'BENTOBOARD_STATE_DIR',
    'BENTOBOARD_AUTH_USER', 'BENTOBOARD_AUTH_PASSWORD',
  ]
  for (const key of keys) savedEnv[key] = process.env[key]
  stateDir = await mkdtemp(join(tmpdir(), 'bentoboard-github-repos-'))
  process.env.BENTOBOARD_APP_ORIGIN = APP_ORIGIN
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
  process.env.BENTOBOARD_STATE_DIR = stateDir
  store = authStore(loadConfig())
})

beforeEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(startConnect).mockClear()
  vi.mocked(getConnectStatus).mockClear()
  vi.mocked(isConnecting).mockClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

afterAll(async () => {
  await store.saveConnection('alice', pendingConnection())
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  await rm(stateDir, { recursive: true, force: true })
})

describe('GitHub repository listing', () => {
  it('sends a bearer token to the HTTPS user/repos endpoint', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input).startsWith(GITHUB_URL)).toBe(true)
      expect(init?.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` })
      return jsonResponse([repository])
    })

    const repositories = await listGitHubRepositories({ token: TOKEN, baseUrl: GITHUB_URL, fetchImpl })

    expect(repositories).toEqual([{
      id: 42,
      fullName: 'alice/site',
      name: 'Site',
      defaultBranch: 'main',
      htmlUrl: 'https://github.com/alice/site',
    }])
    expect(String(vi.mocked(fetchImpl).mock.calls[0][0])).toBe(`${GITHUB_URL}/user/repos?per_page=100&page=1`)
    expect(vi.mocked(fetchImpl).mock.calls[0][1]?.headers).toMatchObject({
      Authorization: `Bearer ${TOKEN}`,
    })
  })

  it('follows pagination past a full page', async () => {
    const fullPage = Array.from({ length: 100 }, (_, index) => ({
      ...repository,
      id: index + 1,
      full_name: `alice/repo-${index + 1}`,
    }))
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) =>
      jsonResponse(String(input).includes('page=2') ? [repository] : fullPage))

    const repositories = await listGitHubRepositories({ token: TOKEN, baseUrl: GITHUB_URL, fetchImpl })

    expect(repositories).toHaveLength(101)
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(2)
  })

  it('refuses a non-HTTPS API base', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse([]))

    await expect(listGitHubRepositories({
      token: TOKEN,
      baseUrl: 'http://api.github.example',
      fetchImpl,
    })).rejects.toThrow('HTTPS')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('GitHub repository routes', () => {
  it('returns 401 from /api/github/repos without a session', async () => {
    const response = await reposRoute.GET(request('/api/github/repos'))

    expect(response.status).toBe(401)
  })

  it('returns the repositories for a signed-in user with a token', async () => {
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection())
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([repository])))

    const response = await reposRoute.GET(request('/api/github/repos', `bb_session=${session}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toMatchObject([{ id: 42, fullName: 'alice/site' }])
  })

  it('starts a connection only for a repository the token can list', async () => {
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection())
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([repository])))

    const missing = await connectRoute.POST(request('/api/github/connect', `bb_session=${session}`, {
      method: 'POST',
      body: JSON.stringify({ repoId: 7 }),
    }))
    expect(missing.status).toBe(404)

    const accepted = await connectRoute.POST(request('/api/github/connect', `bb_session=${session}`, {
      method: 'POST',
      body: JSON.stringify({ repoId: 42 }),
    }))
    expect(accepted.status).toBe(202)
    expect(vi.mocked(startConnect).mock.calls[0][0]).toEqual({
      login: 'alice',
      repoId: 42,
      repoFullName: 'alice/site',
      defaultBranch: 'main',
      token: TOKEN,
      stateDir,
    })
  })

  it('refuses a second connect while one is running', async () => {
    vi.mocked(isConnecting).mockReturnValueOnce(true)
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection())

    const response = await connectRoute.POST(request('/api/github/connect', `bb_session=${session}`, {
      method: 'POST',
      body: JSON.stringify({ repoId: 42 }),
    }))

    expect(response.status).toBe(409)
    expect(startConnect).not.toHaveBeenCalled()
  })

  it('does not report a connection until a repository is picked', async () => {
    const session = await signedIn()
    await store.saveConnection(expectedProfile.login, pendingConnection())

    const response = await meRoute.GET(request('/api/me', `bb_session=${session}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toMatchObject({ connected: false })
  })

  it('reports the connect stage to a signed-in user', async () => {
    const session = await signedIn()

    const response = await statusRoute.GET(request('/api/github/connect/status', `bb_session=${session}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ stage: 'cloning' })
  })

  it('answers the status route with an idle state when no job ran', async () => {
    vi.mocked(getConnectStatus).mockReturnValueOnce({ stage: 'idle' })
    const session = await signedIn()

    const response = await statusRoute.GET(request('/api/github/connect/status', `bb_session=${session}`))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ stage: 'idle' })
    expect((body as { error?: string }).error).toBeUndefined()
  })
})

describe('connect page', () => {
  it('shows the connect error from the status endpoint next to the stage', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/github/repos') return jsonResponse([{
        id: repository.id,
        fullName: repository.full_name,
        name: repository.name,
        defaultBranch: repository.default_branch,
        htmlUrl: repository.html_url,
      }])
      if (url === '/api/github/connect') return jsonResponse({ stage: 'cloning' }, 202)
      if (url === '/api/github/connect/status') {
        return jsonResponse({
          stage: 'failed',
          project: 'alice/site',
          error: 'cloning: spawn git ENOENT',
        })
      }
      throw new Error(`Unexpected fetch to ${url}`)
    }))

    render(createElement(ConnectPage))
    await waitFor(() => expect(screen.getByText('alice/site')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: /Site/ }))

    await waitFor(() => expect(screen.getByText(/spawn git ENOENT/)).toBeTruthy(), { timeout: 3000 })
    expect(screen.queryByText('Connection failed')).toBeNull()
  })

  it('lists repositories and polls until the job is done', async () => {
    let polls = 0
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/github/repos') return jsonResponse([{
        ...repository,
        fullName: 'alice/site',
      }])
      if (url === '/api/github/connect') {
        return jsonResponse({ stage: 'cloning' }, 202)
      }
      if (url === '/api/github/connect/status') {
        polls += 1
        return jsonResponse({ stage: polls > 1 ? 'done' : 'cloning' })
      }
      throw new Error(`Unexpected fetch to ${url}`)
    }))

    render(createElement(ConnectPage))
    await waitFor(() => expect(screen.getByText('alice/site')).toBeTruthy())

    const button = screen.getByRole('button', { name: /Site/ })
    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => expect(screen.getByText('Connected')).toBeTruthy(), { timeout: 3000 })
    const row = screen.getByText('Connected').closest('div.rounded-xl')
    expect(row?.textContent).toContain('alice/site')
    expect(screen.queryByRole('complementary', { name: 'Connection status' })).toBeNull()
  })
})
