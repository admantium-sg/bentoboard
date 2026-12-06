import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

const authState = vi.hoisted(() => ({ store: undefined as unknown }))

vi.mock('@/lib/auth/github', () => ({
  SESSION_COOKIE: 'bb_session',
  STATE_COOKIE: 'bb_oauth_state',
  SESSION_MAX_AGE: 8 * 60 * 60,
  authCookie: (maxAge: number, sameSite: string = 'lax') => ({
    maxAge,
    path: '/',
    httpOnly: true,
    sameSite,
  }),
  authStore: () => authState.store,
}))

import { clearCredentials, clearLogin, removeClone } from '../lib/auth/cleanup'
import { SIGN_IN_REQUIRED_HEADER } from '../lib/auth/signin'
import { AuthStore, type ConnectionRecord, type UserProfile } from '../lib/auth/session-store'
import { clearTokenCheckCache, githubTokenCheck } from '../lib/auth/token-check'
import { repoPathFor } from '../lib/git/state'
import * as logoutRoute from '../app/api/logout/route'
import * as meRoute from '../app/api/me/route'

const alice: UserProfile = {
  id: 'github-1',
  login: 'alice',
  name: 'Alice Example',
  avatarUrl: 'https://example.test/alice.png',
}

const bob: UserProfile = {
  id: 'github-2',
  login: 'bob',
  name: 'Bob Example',
  avatarUrl: 'https://example.test/bob.png',
}

const ENV_KEYS = [
  'BENTOBOARD_APP_ORIGIN',
  'BENTOBOARD_STATE_DIR',
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
]

let stateDir: string
let savedEnv: Record<string, string | undefined>

function request(path: string, cookie?: string, headers: Record<string, string> = {}): NextRequest {
  const all = { ...headers }
  if (cookie !== undefined) all.cookie = cookie
  return new NextRequest(`http://localhost${path}`, { headers: all })
}

function connection(stateDir: string, login: string): ConnectionRecord {
  return {
    githubRepoId: 42,
    repoFullName: 'team/example',
    defaultBranch: 'main',
    repoPath: repoPathFor(stateDir, login),
    githubToken: 'glpat-secret-1234567890',
    tokenExpiresAt: null,
    refreshToken: '',
  }
}

/** A login with a user, a token, a connection and a session. */
async function signedIn(login = 'alice', profile: UserProfile = alice): Promise<string> {
  const store = authState.store as AuthStore
  await store.upsertUser(profile)
  await store.setGitHubToken(login, 'glpat-secret-1234567890', { id: `sign-in-${login}` })
  await store.saveConnection(login, connection(stateDir, login))
  return store.createSession(login)
}

/** The clone of a login on disk. */
async function cloneOf(login: string): Promise<string> {
  const repo = repoPathFor(stateDir, login)
  await mkdir(join(repo, '.git'), { recursive: true })
  return repo
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

beforeAll(async () => {
  savedEnv = {}
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key]
  stateDir = await mkdtemp(join(tmpdir(), 'bentoboard-cleanup-'))
  process.env.BENTOBOARD_APP_ORIGIN = 'https://bentoboard.example'
  process.env.BENTOBOARD_STATE_DIR = stateDir
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
})

beforeEach(() => {
  clearTokenCheckCache()
  authState.store = new AuthStore(stateDir)
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  for (const key of ENV_KEYS) {
    const value = savedEnv[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  await rm(stateDir, { recursive: true, force: true, maxRetries: 3 })
})

describe('the logout', () => {
  it('deletes the session, the token, the connection and the clone', async () => {
    const session = await signedIn()
    const repo = await cloneOf('alice')

    const response = await logoutRoute.POST(request('/api/logout', `bb_session=${session}`, {
      accept: 'application/json',
    }))

    expect(response.status).toBe(200)
    const store = authState.store as AuthStore
    await expect(store.userForToken(session)).resolves.toBeNull()
    await expect(store.getConnection('alice')).resolves.toBeNull()
    expect(await exists(repo)).toBe(false)
  })

  it('clears the cookies of the session', async () => {
    const session = await signedIn()

    const response = await logoutRoute.POST(request('/api/logout', `bb_session=${session}`))

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('https://bentoboard.example/')
    const cookies = response.headers.getSetCookie().join(';')
    expect(cookies).toContain('bb_session=')
    expect(cookies).toContain('bb_oauth_state=')
  })

  it('leaves the data of another login alone', async () => {
    const session = await signedIn()
    const bobSession = await signedIn('bob', bob)
    const other = await cloneOf('bob')

    await logoutRoute.POST(request('/api/logout', `bb_session=${session}`))

    const store = authState.store as AuthStore
    expect(await exists(other)).toBe(true)
    await expect(store.getConnection('bob')).resolves.not.toBeNull()
    await expect(store.userForToken(bobSession)).resolves.not.toBeNull()
  })
})

describe('an expired session', () => {
  it('deletes the auth data of the login', async () => {
    const session = await signedIn()
    await cloneOf('alice')
    const store = authState.store as AuthStore

    // The session runs out after eight hours.
    const expired = new AuthStore(stateDir, () => new Date(Date.now() + 9 * 60 * 60 * 1000))
    const state = await expired.sessionState(session)
    expect(state?.expired).toBe(true)

    await clearCredentials(store, 'alice')

    await expect(store.userForToken(session)).resolves.toBeNull()
    await expect(store.getConnection('alice')).resolves.toBeNull()
  })

  it('answers with the header that sends the browser to the start page', async () => {
    const session = await signedIn()
    // The store of the app runs out the session.
    authState.store = new AuthStore(stateDir, () => new Date(Date.now() + 9 * 60 * 60 * 1000))

    const response = await meRoute.GET(request('/api/me', `bb_session=${session}`))

    expect(response.status).toBe(401)
    expect(response.headers.get(SIGN_IN_REQUIRED_HEADER)).toBe('1')
    // The auth data of the login is gone, the clone stays.
    await expect((authState.store as AuthStore).getConnection('alice')).resolves.toBeNull()
  })

  it('stays quiet when there is no session at all', async () => {
    const response = await meRoute.GET(request('/api/me'))

    expect(response.status).toBe(401)
    expect(response.headers.get(SIGN_IN_REQUIRED_HEADER)).toBeNull()
  })
})

describe('a session of an earlier sign-in', () => {
  it('keeps the credentials of the active sign-in', async () => {
    const session = await signedIn()
    const store = authState.store as AuthStore

    // A new sign-in: the token gets a new id, the old session is replaced.
    await store.setGitHubToken('alice', 'glpat-secret-1234567890', { id: 'sign-in-2' })

    const state = await store.sessionState(session)
    expect(state?.superseded).toBe(true)

    const response = await meRoute.GET(request('/api/me', `bb_session=${session}`))

    expect(response.status).toBe(401)
    expect(response.headers.get(SIGN_IN_REQUIRED_HEADER)).toBe('1')
    // The credentials of the active sign-in stay untouched.
    await expect(store.getConnection('alice')).resolves.not.toBeNull()
    await expect(store.userForToken(session)).resolves.toBeNull()
  })
})

describe('the cleanup', () => {
  it('removes the clone of a login and the copies a reconnect left behind', async () => {
    const repo = repoPathFor(stateDir, 'alice')
    await mkdir(join(repo, '.git'), { recursive: true })
    const previous = join(repo, '..', 'repo.previous-1')
    await mkdir(previous, { recursive: true })

    const removed = await removeClone(stateDir, 'alice')

    expect(removed).toContain('repo')
    expect(await exists(repo)).toBe(false)
    expect(await exists(previous)).toBe(false)
  })

  it('leaves a path outside of the state directory alone', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'bentoboard-outside-'))
    try {
      const removed = await removeClone(stateDir, 'alice', outside)
      expect(removed).toEqual([])
      expect(await exists(outside)).toBe(true)
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  })

  it('deletes the credentials and the clone on a logout', async () => {
    await signedIn()
    const repo = await cloneOf('alice')
    const store = authState.store as AuthStore

    const removed = await clearLogin(store, stateDir, 'alice')

    expect(removed).toContain('repo')
    expect(await exists(repo)).toBe(false)
    await expect(store.getConnection('alice')).resolves.toBeNull()
  })
})

describe('the check of the token', () => {
  it('proves a dead token with a 401', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 401 }))

    const check = await githubTokenCheck('glpat-token-401', { fetchImpl })

    expect(check.ok).toBe(false)
    expect(check.definitive).toBe(true)
  })

  it('proves nothing with a 403, so the local data stays', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 403 }))

    const check = await githubTokenCheck('glpat-token-403', { fetchImpl })

    expect(check.ok).toBe(false)
    expect(check.definitive).toBe(false)
  })

  it('keeps a token that GitHub accepted', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))

    const check = await githubTokenCheck('glpat-token-200', { fetchImpl })

    expect(check.ok).toBe(true)
  })
})
