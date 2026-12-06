import 'server-only'

import { loadConfig, type AppConfig } from '../git/config'
import { parseTokenPayload } from './github-token'
import { AuthStore, type UserProfile } from './session-store'

export interface GitHubIdentity {
  profile: UserProfile
  token: string
  /** The refresh token of GitHub, empty when GitHub issued none. */
  refreshToken: string
  /** Seconds until the token runs out, zero when GitHub says nothing. */
  expiresIn: number
}

export const SESSION_COOKIE = 'bb_session'
export const STATE_COOKIE = 'bb_oauth_state'
/** The session lives one work day. */
export const SESSION_MAX_AGE = 8 * 60 * 60
export const STATE_MAX_AGE = 10 * 60

const AUTHORIZE_ENDPOINT = 'https://github.com/login/oauth/authorize'
const TOKEN_ENDPOINT = 'https://github.com/login/oauth/access_token'
const PROFILE_ENDPOINT = 'https://api.github.com/user'

let sharedStore: AuthStore | undefined
let sharedStateDir: string | undefined

export function authStore(config: AppConfig = loadConfig()): AuthStore {
  if (sharedStore === undefined || sharedStateDir !== config.stateDir) {
    sharedStore = new AuthStore(config.stateDir)
    sharedStateDir = config.stateDir
  }
  return sharedStore
}

/**
 * The cookie of a sign-in.
 *
 * The session cookie is `strict`: it is only sent to the app itself. The state
 * cookie of the OAuth dance has to be `lax`, it comes back from GitHub with a
 * navigation.
 */
export function authCookie(maxAge: number, sameSite: 'lax' | 'strict' = 'lax') {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite,
    path: '/',
    maxAge,
  }
}

export function githubAuthorizeUrl(input: {
  clientId: string
  redirectUri: string
  state: string
}): string {
  const url = new URL(AUTHORIZE_ENDPOINT)
  url.searchParams.set('client_id', input.clientId)
  url.searchParams.set('redirect_uri', input.redirectUri)
  url.searchParams.set('scope', 'repo read:user')
  url.searchParams.set('state', input.state)
  return url.toString()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseProfile(value: unknown): UserProfile {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isInteger(value.id) ||
    typeof value.login !== 'string' ||
    typeof value.avatar_url !== 'string'
  ) {
    throw new Error('Invalid GitHub profile')
  }

  return {
    id: String(value.id),
    login: value.login,
    name: typeof value.name === 'string' ? value.name : value.login,
    avatarUrl: value.avatar_url,
  }
}

export async function exchangeGitHubCode(input: {
  code: string
  clientId: string
  clientSecret: string
  redirectUri: string
  fetchImpl?: typeof fetch
}): Promise<GitHubIdentity> {
  const fetchImpl = input.fetchImpl ?? fetch
  const tokenResponse = await fetchImpl(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: input.clientId,
      client_secret: input.clientSecret,
      code: input.code,
      redirect_uri: input.redirectUri,
    }),
  })
  if (!tokenResponse.ok) throw new Error('GitHub token exchange failed')

  const tokenPayload: unknown = await tokenResponse.json()
  const parsed = parseTokenPayload(tokenPayload)
  if (parsed === null) {
    throw new Error('GitHub token exchange returned no token')
  }

  const profileResponse = await fetchImpl(PROFILE_ENDPOINT, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${parsed.accessToken}`,
    },
  })
  if (!profileResponse.ok) throw new Error('GitHub profile request failed')

  const profilePayload: unknown = await profileResponse.json()
  return {
    profile: parseProfile(profilePayload),
    token: parsed.accessToken,
    // GitHub only sends these when the OAuth app hands out expiring tokens.
    refreshToken: parsed.refreshToken,
    expiresIn: parsed.expiresIn,
  }
}
