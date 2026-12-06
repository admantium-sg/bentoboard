import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const pushBranchMock = vi.hoisted(() => vi.fn())
const refreshTokenMock = vi.hoisted(() => vi.fn())

vi.mock('../lib/git/repo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/git/repo')>()
  return { ...actual, pushBranch: pushBranchMock }
})

vi.mock('../lib/auth/resolve', () => ({
  refreshToken: refreshTokenMock,
}))

import { refreshToken } from '../lib/auth/resolve'
import { publishInBackground } from '../lib/git/publish'
import { makeGitEnv, type GitRepo } from '../lib/git/repo'
import { getSyncStatus } from '../lib/git/status'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const LOGIN = 'alice'
const AUTH_ERROR = "git failed: fatal: Authentication failed for 'https://github.com/admantium-sg/notebook'"

async function waitFor(check: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('The status never changed')
}

function context(dir: string, refresh: () => Promise<string | null>) {
  return {
    repoPath: dir,
    branch: 'main',
    login: LOGIN,
    stateDir: dir,
    reset: async () => ({ ok: true }),
    refreshToken: refresh,
  }
}

describe('a push that runs into the expired token', () => {
  it('refreshes the token and pushes once more', async () => {
    pushBranchMock.mockReset()
    refreshTokenMock.mockReset()
    refreshTokenMock.mockResolvedValue('gho_fresh')
    pushBranchMock
      .mockRejectedValueOnce(new Error(AUTH_ERROR))
      .mockResolvedValueOnce(undefined)

    const dir = `/tmp/bentoboard-publish-retry-${Date.now()}`
    const repo: GitRepo = { dir, env: makeGitEnv('gho_old', 'oauth2', dir) }

    publishInBackground(
      repo,
      context(dir, async () => refreshToken(LOGIN, { token: 'gho_old', expiresAt: null, refreshToken: 'ghr_old' }))
    )

    await waitFor(() => getSyncStatus(LOGIN)?.lastResult === 'ok')

    expect(pushBranchMock).toHaveBeenCalledTimes(2)
    expect(refreshTokenMock).toHaveBeenCalledTimes(1)
    expect(getSyncStatus(LOGIN)?.error).toBeUndefined()
  })

  it('names the expired sign-in when the token cannot be refreshed', async () => {
    pushBranchMock.mockReset()
    refreshTokenMock.mockReset()
    refreshTokenMock.mockResolvedValue(null)
    pushBranchMock.mockRejectedValue(new Error(AUTH_ERROR))

    const dir = `/tmp/bentoboard-publish-expired-${Date.now()}`
    const repo: GitRepo = { dir, env: makeGitEnv('gho_old', 'oauth2', dir) }

    publishInBackground(
      repo,
      context(dir, async () => refreshToken(LOGIN, { token: 'gho_old', expiresAt: null, refreshToken: '' }))
    )

    await waitFor(() => getSyncStatus(LOGIN)?.lastResult === 'failed')

    const status = getSyncStatus(LOGIN)
    expect(status?.error).toContain('sign in again')
    expect(pushBranchMock).toHaveBeenCalledTimes(1)
  })
})
