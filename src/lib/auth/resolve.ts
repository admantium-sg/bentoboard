import { loadConfig } from '../git/config'
import { authStore } from './github'
import { expiresAtFrom, isTokenExpired, refreshGitHubToken } from './github-token'
import type { AuthStore } from './session-store'

/** The token of a login, with what is needed to refresh it. */
export interface TokenInput {
  /** The token in use. */
  token: string
  /** ISO date when the token runs out, empty when it does not expire. */
  expiresAt?: string | null
  /** The refresh token of GitHub, empty when there is none. */
  refreshToken?: string
}

export interface TokenResolution {
  /** The token to use for the remote operation. */
  token: string
  /** The token was replaced by a fresh one. */
  refreshed: boolean
  /** The sign-in is gone and cannot be refreshed: the user has to sign in again. */
  expired: boolean
  /** ISO date when the token in use runs out, empty when it does not expire. */
  expiresAt: string | null
}

export interface TokenOptions {
  /** The current time in milliseconds. */
  now?: number
  /** The fetch used for the token endpoint. */
  fetchImpl?: typeof fetch
  /** The store that keeps the new token. */
  store?: AuthStore
  /** The client id of the OAuth app, read from the config when it is not given. */
  clientId?: string
  /** The client secret of the OAuth app, read from the config when it is not given. */
  clientSecret?: string
}

function credentials(options: TokenOptions): { clientId: string; clientSecret: string } {
  if (options.clientId !== undefined && options.clientSecret !== undefined) {
    return { clientId: options.clientId, clientSecret: options.clientSecret }
  }
  const config = loadConfig()
  return { clientId: config.githubClientId, clientSecret: config.githubClientSecret }
}

/**
 * Refresh the GitHub token of a login.
 *
 * Returns the new token, or null when the token cannot be refreshed: there is no
 * refresh token, or GitHub refuses the old one. The new token is written to the
 * store, so the next remote operation uses it too.
 */
export async function refreshToken(
  login: string,
  input: TokenInput,
  options: TokenOptions = {}
): Promise<string | null> {
  const fresh = await refreshWithExpiry(login, input, options)
  return fresh === null ? null : fresh.token
}

/**
 * The refresh of the GitHub token of a login, with the lifetime of the new token.
 *
 * Returns null when the token cannot be refreshed: there is no refresh token, or
 * GitHub refuses the old one.
 */
export async function refreshWithExpiry(
  login: string,
  input: TokenInput,
  options: TokenOptions = {}
): Promise<{ token: string; expiresAt: string | null } | null> {
  if (input.refreshToken === undefined || input.refreshToken === '') return null

  const { clientId, clientSecret } = credentials(options)
  const payload = await refreshGitHubToken(
    { clientId, clientSecret, refreshToken: input.refreshToken },
    options.fetchImpl
  )
  if (payload === null) return null

  const now = options.now ?? Date.now()
  const expiresAt = expiresAtFrom(payload.expiresIn, now)
  const refreshTokenValue = payload.refreshToken !== '' ? payload.refreshToken : input.refreshToken

  try {
    const store = options.store ?? authStore(loadConfig())
    await store.setGitHubToken(login, payload.accessToken, {
      expiresAt,
      refreshToken: refreshTokenValue,
    })
  } catch (error) {
    // The new token works for this operation, the store only keeps it for the next one.
    console.error(`The refreshed GitHub token of ${login} could not be stored:`, error)
  }

  return { token: payload.accessToken, expiresAt }
}

/**
 * The token to use for a remote operation.
 *
 * A token that ran out is refreshed before the operation. A token that cannot be
 * refreshed is reported as expired, the user has to sign in again.
 */
export async function resolveGitHubToken(
  login: string,
  input: TokenInput,
  options: TokenOptions = {}
): Promise<TokenResolution> {
  const now = options.now ?? Date.now()
  if (!isTokenExpired(input.expiresAt, now)) {
    return {
      token: input.token,
      refreshed: false,
      expired: false,
      expiresAt: input.expiresAt ?? null,
    }
  }

  const fresh = await refreshWithExpiry(login, input, options)
  if (fresh === null) {
    return { token: input.token, refreshed: false, expired: true, expiresAt: input.expiresAt ?? null }
  }
  return { token: fresh.token, refreshed: true, expired: false, expiresAt: fresh.expiresAt }
}
