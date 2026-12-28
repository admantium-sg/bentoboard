import { loadConfig } from '../git/config'
import { authStore } from './github'
import { expiresAtFrom, isTokenExpired, refreshGitHubToken } from './github-token'
import type { AuthStore } from './session-store'

export interface TokenInput {
  token: string
  expiresAt?: string | null
  refreshToken?: string
}

export interface TokenResolution {
  token: string
  refreshed: boolean
  expired: boolean
  expiresAt: string | null
}

export interface TokenOptions {
  now?: number
  fetchImpl?: typeof fetch
  store?: AuthStore
  clientId?: string
  clientSecret?: string
}

function credentials(options: TokenOptions): { clientId: string; clientSecret: string } {
  if (options.clientId !== undefined && options.clientSecret !== undefined) {
    return { clientId: options.clientId, clientSecret: options.clientSecret }
  }
  const config = loadConfig()
  return { clientId: config.githubClientId, clientSecret: config.githubClientSecret }
}

export async function refreshToken(
  login: string,
  input: TokenInput,
  options: TokenOptions = {}
): Promise<string | null> {
  const fresh = await refreshWithExpiry(login, input, options)
  return fresh === null ? null : fresh.token
}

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
    console.error(`The refreshed GitHub token of ${login} could not be stored:`, error)
  }

  return { token: payload.accessToken, expiresAt }
}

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
