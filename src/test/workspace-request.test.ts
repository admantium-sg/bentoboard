import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { clearTokenCheckCache, setTokenChecker } from '../lib/auth/token-check'
import {
  HttpError,
  setWorkspaceLookup,
  workspaceForRequest,
  type WorkspaceLookup,
} from '../lib/workspace-request'

vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

const githubConfig: GitHubConfig = {
  appOrigin: 'https://bentoboard.example',
  githubClientId: 'github-client',
  githubClientSecret: 'github-secret',
  stateDir: path.join(tmpdir(), 'bentoboard-session-state'),
  pushIntervalMs: 300000,
}

function requestWithCookie(cookie?: string): Request {
  return new Request('http://localhost', cookie === undefined ? {} : { headers: { cookie } })
}

function lookupWithUser(): WorkspaceLookup {
  return {
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: '/srv/bentoboard/users/alice/repo', githubToken: 'gh-token' })),
  }
}

async function expectHttpError(result: Promise<string>, status: number): Promise<void> {
  await expect(result).rejects.toBeInstanceOf(HttpError)
  await expect(result).rejects.toMatchObject({ status })
}

describe('workspaceForRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearTokenCheckCache()
    // The default of the test setup: a token is valid unless a test says otherwise.
    setTokenChecker(async () => ({ ok: true }))
  })

  afterEach(() => {
    setTokenChecker(async () => ({ ok: true }))
    clearTokenCheckCache()
    vi.unstubAllGlobals()
  })

  it('rejects a github request without a session with 401', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setWorkspaceLookup(lookupWithUser())

    await expectHttpError(workspaceForRequest(requestWithCookie()), 401)
  })

  it('rejects a github request without the bb_session cookie with 401', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setWorkspaceLookup(lookupWithUser())

    await expectHttpError(workspaceForRequest(requestWithCookie('other=token')), 401)
  })

  it('rejects an unknown session token with 401', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setWorkspaceLookup({
      userForToken: vi.fn(async () => null),
      getConnection: vi.fn(async () => ({ repoPath: '/srv/bentoboard/users/alice/repo', githubToken: 'gh-token' })),
    })

    await expectHttpError(workspaceForRequest(requestWithCookie('bb_session=token')), 401)
  })

  it('rejects a session without a connection with 409', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => null),
    })

    await expectHttpError(workspaceForRequest(requestWithCookie('bb_session=token')), 409)
  })

  it('rejects a connection without a repository path with 409', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: '', githubToken: 'gh-token' })),
    })

    await expectHttpError(workspaceForRequest(requestWithCookie('bb_session=token')), 409)
  })

  it('returns the connected repository path', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setWorkspaceLookup(lookupWithUser())

    await expect(workspaceForRequest(requestWithCookie('bb_session=token'))).resolves.toBe(
      '/srv/bentoboard/users/alice/repo'
    )
  })

  it('rejects a token that GitHub refuses with 401 and drops the session', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setTokenChecker(async () => ({
      ok: false,
      reason: 'revoked',
      message: 'The GitHub sign-in was revoked — sign in again',
    }))
    const deleteSession = vi.fn(async () => {})
    setWorkspaceLookup({ ...lookupWithUser(), deleteSession })

    await expectHttpError(workspaceForRequest(requestWithCookie('bb_session=token')), 401)
    expect(deleteSession).toHaveBeenCalledWith('token')
  })

  it('rejects a missing token with 401', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: '/srv/bentoboard/users/alice/repo', githubToken: '' })),
    })

    await expectHttpError(workspaceForRequest(requestWithCookie('bb_session=token')), 401)
  })

  it('works with a token that was refreshed after it ran out', async () => {
    vi.mocked(loadConfig).mockReturnValue(githubConfig)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            access_token: 'gh-token-new',
            token_type: 'bearer',
            expires_in: 28800,
            refresh_token: 'ghr-new',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
    )
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({
        repoPath: '/srv/bentoboard/users/alice/repo',
        githubToken: 'gh-token-old',
        // The lifetime of the old token — it ran out.
        tokenExpiresAt: '2020-01-01T00:00:00.000Z',
        refreshToken: 'ghr-old',
      })),
    })

    await expect(workspaceForRequest(requestWithCookie('bb_session=token'))).resolves.toBe(
      '/srv/bentoboard/users/alice/repo'
    )
  })
})
