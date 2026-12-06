import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import {
  clearTokenCheckCache,
  setTokenChecker,
  TOKEN_MESSAGES,
} from '../lib/auth/token-check'
import { AuthStore, newSignInId } from '../lib/auth/session-store'
import {
  HttpError,
  setWorkspaceLookup,
  workspaceForRequest,
  type WorkspaceLookup,
} from '../lib/workspace-request'

const githubConfig: GitHubConfig = {
  appOrigin: 'https://bentoboard.example',
  githubClientId: 'github-client',
  githubClientSecret: 'github-secret',
  stateDir: path.join(tmpdir(), 'bentoboard-hardening-state'),
  pushIntervalMs: 300000,
}

function requestWithSession(token = 'session-token'): Request {
  return new Request('http://localhost', { headers: { cookie: `bb_session=${token}` } })
}

async function expectStatus(result: Promise<string>, status: number): Promise<void> {
  await expect(result).rejects.toBeInstanceOf(HttpError)
  await expect(result).rejects.toMatchObject({ status })
}

describe('the token behind a session', () => {
  beforeEach(() => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    clearTokenCheckCache()
    setTokenChecker(async () => ({ ok: true }))
  })

  afterEach(() => {
    setTokenChecker(async () => ({ ok: true }))
    clearTokenCheckCache()
  })

  it('rejects a request without a token with 401', async () => {
    const lookup: WorkspaceLookup = {
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: '/srv/bentoboard/users/alice/repo' })),
      deleteSession: vi.fn(async () => {}),
    }
    setWorkspaceLookup(lookup)

    await expectStatus(workspaceForRequest(requestWithSession()), 401)
    expect(lookup.deleteSession).toHaveBeenCalledWith('session-token')
  })

  it('rejects a request whose token GitHub refused with 401', async () => {
    setTokenChecker(async () => ({
      ok: false,
      reason: 'revoked',
      message: TOKEN_MESSAGES.revoked,
    }))
    const lookup: WorkspaceLookup = {
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({
        repoPath: '/srv/bentoboard/users/alice/repo',
        githubToken: 'gh-token',
      })),
      deleteSession: vi.fn(async () => {}),
    }
    setWorkspaceLookup(lookup)

    await expectStatus(workspaceForRequest(requestWithSession()), 401)
    expect(lookup.deleteSession).toHaveBeenCalledWith('session-token')
  })

  it('rejects a request with a token that ran out with 401', async () => {
    setTokenChecker(async () => ({
      ok: false,
      reason: 'expired',
      message: TOKEN_MESSAGES.expired,
    }))
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({
        repoPath: '/srv/bentoboard/users/alice/repo',
        githubToken: 'gh-token',
        tokenExpiresAt: '2020-01-01T00:00:00.000Z',
      })),
      deleteSession: vi.fn(async () => {}),
    })

    await expectStatus(workspaceForRequest(requestWithSession()), 401)
  })

  it('lets a request through with a valid token', async () => {
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({
        repoPath: '/srv/bentoboard/users/alice/repo',
        githubToken: 'gh-token',
      })),
    })

    await expect(workspaceForRequest(requestWithSession())).resolves.toBe(
      '/srv/bentoboard/users/alice/repo'
    )
  })
})

describe('the sessions of a login', () => {
  let stateDir: string
  let store: AuthStore
  let now: Date

  beforeEach(async () => {
    stateDir = await mkdtemp(path.join(tmpdir(), 'bentoboard-hardening-'))
    now = new Date('2026-12-06T08:00:00.000Z')
    store = new AuthStore(stateDir, () => now)
    await store.upsertUser({
      id: '1',
      login: 'alice',
      name: 'Alice',
      avatarUrl: 'https://example.invalid/avatar',
    })
  })

  it('ends the earlier sessions when a new sign-in happens', async () => {
    const first = await store.createSession('alice')
    const signInId = newSignInId()
    await store.setGitHubToken('alice', 'gh-token-old', { id: signInId })
    const second = await store.createSession('alice', signInId)

    await expect(store.userForToken(first)).resolves.toBeNull()
    await expect(store.userForToken(second)).resolves.not.toBeNull()
  })

  it('ends a session when the sign-in behind it is replaced', async () => {
    const signInId = newSignInId()
    await store.setGitHubToken('alice', 'gh-token-old', { id: signInId })
    const session = await store.createSession('alice', signInId)

    // A new sign-in with a new token: the session of the earlier one is over.
    await store.setGitHubToken('alice', 'gh-token-new', { id: newSignInId() })

    await expect(store.userForToken(session)).resolves.toBeNull()
  })

  it('keeps the session when the token is only refreshed', async () => {
    const signInId = newSignInId()
    await store.setGitHubToken('alice', 'gh-token-old', { id: signInId })
    const session = await store.createSession('alice', signInId)

    // A refresh keeps the sign-in: only the token changes.
    await store.setGitHubToken('alice', 'gh-token-fresh', { expiresAt: null })

    await expect(store.userForToken(session)).resolves.not.toBeNull()
  })

  it('ends every session of the login on the logout', async () => {
    const first = await store.createSession('alice')
    const second = await store.createSession('alice')

    await store.deleteSessionsOfLogin('alice')

    await expect(store.userForToken(first)).resolves.toBeNull()
    await expect(store.userForToken(second)).resolves.toBeNull()
  })

  it('expires a session after eight hours', async () => {
    const session = await store.createSession('alice')

    now = new Date('2026-12-06T15:59:00.000Z')
    await expect(store.userForToken(session)).resolves.not.toBeNull()

    now = new Date('2026-12-06T16:00:01.000Z')
    await expect(store.userForToken(session)).resolves.toBeNull()
  })
})
