import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import {
  HttpError,
  setWorkspaceLookup,
  workspaceForRequest,
  type WorkspaceLookup,
} from '../lib/workspace-request'

vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

const githubConfig: GitHubConfig = {
  kind: 'github',
  appOrigin: 'https://bentoboard.example',
  githubClientId: 'github-client',
  githubClientSecret: 'github-secret',
  githubUrl: 'https://github.com',
  stateDir: '/srv/bentoboard',
  pushIntervalMs: 300000,
}

function requestWithCookie(cookie?: string): Request {
  return new Request('http://localhost', cookie === undefined ? {} : { headers: { cookie } })
}

function lookupWithUser(): WorkspaceLookup {
  return {
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: '/srv/bentoboard/users/alice/repo' })),
  }
}

async function expectHttpError(result: Promise<string>, status: number): Promise<void> {
  await expect(result).rejects.toBeInstanceOf(HttpError)
  await expect(result).rejects.toMatchObject({ status })
}

describe('workspaceForRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns the configured folder in local mode without a cookie', async () => {
    vi.mocked(loadConfig).mockReturnValue({ kind: 'local', workspaceFolder: '/tmp/local-ws' })

    await expect(workspaceForRequest(requestWithCookie())).resolves.toBe('/tmp/local-ws')
  })

  it('ignores the session cookie in local mode', async () => {
    vi.mocked(loadConfig).mockReturnValue({ kind: 'local', workspaceFolder: '/tmp/local-ws' })

    await expect(workspaceForRequest(requestWithCookie('bb_session=token'))).resolves.toBe('/tmp/local-ws')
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
      getConnection: vi.fn(async () => ({ repoPath: '/srv/bentoboard/users/alice/repo' })),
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
      getConnection: vi.fn(async () => ({ repoPath: '' })),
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
})
