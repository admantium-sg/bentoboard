import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import {
  expiresAtFrom,
  isAuthError,
  isTokenExpired,
  parseTokenPayload,
} from '../lib/auth/github-token'
import { resolveGitHubToken } from '../lib/auth/resolve'
import { AuthStore } from '../lib/auth/session-store'

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-token-'))
})

afterAll(async () => {
  // The host removes the directory while a write of the store is still on its way:
  // the removal of the nested directories needs a retry.
  await rm(root, { recursive: true, force: true, maxRetries: 3 })
})

function tokenResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

describe('the token of GitHub', () => {
  it('reads the lifetime and the refresh token out of the response', () => {
    const payload = parseTokenPayload({
      access_token: 'gho_token',
      expires_in: 28800,
      refresh_token: 'ghr_refresh',
    })

    expect(payload?.accessToken).toBe('gho_token')
    expect(payload?.expiresIn).toBe(28800)
    expect(payload?.refreshToken).toBe('ghr_refresh')
  })

  it('keeps a token without a lifetime as one that does not expire', () => {
    const payload = parseTokenPayload({ access_token: 'gho_token' })

    expect(payload?.expiresIn).toBe(0)
    expect(payload?.refreshToken).toBe('')
    expect(isTokenExpired(payload?.expiresIn ? expiresAtFrom(payload.expiresIn, Date.now()) : null, Date.now())).toBe(false)
  })

  it('knows when a token ran out', () => {
    const now = Date.parse('2026-12-06T09:00:00Z')

    expect(isTokenExpired('2026-12-06T08:00:00Z', now)).toBe(true)
    expect(isTokenExpired('2026-12-06T10:00:00Z', now)).toBe(false)
    expect(isTokenExpired(null, now)).toBe(false)
    expect(isTokenExpired('', now)).toBe(false)
  })

  it('recognises the error of an expired token', () => {
    expect(isAuthError(new Error("git failed: fatal: Authentication failed for 'https://github.com/x/y'"))).toBe(true)
    expect(isAuthError(new Error('git failed: remote: Invalid username or token.'))).toBe(true)
    expect(isAuthError(new Error('git failed: fatal: could not read Username'))).toBe(true)
    expect(isAuthError(new Error('git failed: ! [rejected] main -> main (non-fast-forward)'))).toBe(false)
  })
})

describe('the token of a login', () => {
  it('refreshes a token that ran out and keeps the new one', async () => {
    const stateDir = path.join(root, 'refresh')
    const store = new AuthStore(stateDir)
    const expired = new Date(Date.now() - 60_000).toISOString()

    await store.setGitHubToken('alice', 'gho_old', { expiresAt: expired, refreshToken: 'ghr_old' })
    const connection = await store.getConnection('alice')
    expect(connection?.tokenExpiresAt).toBe(expired)
    expect(connection?.refreshToken).toBe('ghr_old')

    const fetchImpl = vi.fn(async () =>
      tokenResponse({ access_token: 'gho_new', expires_in: 28800, refresh_token: 'ghr_new' })
    )

    const resolution = await resolveGitHubToken(
      'alice',
      {
        token: connection?.githubToken ?? '',
        expiresAt: connection?.tokenExpiresAt ?? null,
        refreshToken: connection?.refreshToken ?? '',
      },
      { fetchImpl, clientId: 'client', clientSecret: 'secret', store }
    )

    expect(resolution.refreshed).toBe(true)
    expect(resolution.expired).toBe(false)
    expect(resolution.token).toBe('gho_new')
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    // The new token is kept for the next remote operation.
    const after = await store.getConnection('alice')
    expect(after?.githubToken).toBe('gho_new')
    expect(after?.refreshToken).toBe('ghr_new')
    expect(after?.tokenExpiresAt).not.toBe(expired)
  })

  it('reports the expired sign-in when the token cannot be refreshed', async () => {
    const stateDir = path.join(root, 'expired')
    const store = new AuthStore(stateDir)
    const expired = new Date(Date.now() - 60_000).toISOString()

    await store.setGitHubToken('alice', 'gho_old', { expiresAt: expired })

    const resolution = await resolveGitHubToken(
      'alice',
      { token: 'gho_old', expiresAt: expired, refreshToken: '' },
      { clientId: 'client', clientSecret: 'secret', store }
    )

    expect(resolution.expired).toBe(true)
    expect(resolution.refreshed).toBe(false)
    expect(resolution.token).toBe('gho_old')
  })

  it('keeps a token that is still valid', async () => {
    const store = new AuthStore(path.join(root, 'valid'))
    const fetchImpl = vi.fn(async () => tokenResponse({ access_token: 'gho_new' }))

    const resolution = await resolveGitHubToken(
      'alice',
      { token: 'gho_old', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), refreshToken: 'ghr_old' },
      { fetchImpl, clientId: 'client', clientSecret: 'secret', store }
    )

    expect(resolution.token).toBe('gho_old')
    expect(resolution.refreshed).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
