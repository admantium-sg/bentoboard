
export const TOKEN_ENDPOINT = 'https://github.com/login/oauth/access_token'

export interface TokenPayload {
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseTokenPayload(value: unknown): TokenPayload | null {
  if (!isRecord(value) || typeof value.access_token !== 'string') return null

  return {
    accessToken: value.access_token,
    refreshToken: typeof value.refresh_token === 'string' ? value.refresh_token : '',
    expiresIn:
      typeof value.expires_in === 'number' && Number.isFinite(value.expires_in)
        ? value.expires_in
        : 0,
  }
}

export async function requestToken(
  body: Record<string, string>,
  fetchImpl: typeof fetch = fetch
): Promise<TokenPayload | null> {
  const response = await fetchImpl(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) return null

  const payload: unknown = await response.json().catch(() => null)
  return parseTokenPayload(payload)
}

export async function exchangeCode(
  input: {
    code: string
    clientId: string
    clientSecret: string
    redirectUri: string
  },
  fetchImpl: typeof fetch = fetch
): Promise<TokenPayload | null> {
  return requestToken(
    {
      client_id: input.clientId,
      client_secret: input.clientSecret,
      code: input.code,
      redirect_uri: input.redirectUri,
    },
    fetchImpl
  )
}

export async function refreshGitHubToken(
  input: {
    clientId: string
    clientSecret: string
    refreshToken: string
  },
  fetchImpl: typeof fetch = fetch
): Promise<TokenPayload | null> {
  if (input.clientId === '' || input.clientSecret === '' || input.refreshToken === '') {
    return null
  }

  return requestToken(
    {
      client_id: input.clientId,
      client_secret: input.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: input.refreshToken,
    },
    fetchImpl
  )
}

export function expiresAtFrom(expiresIn: number, nowMs: number): string | null {
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) return null
  return new Date(nowMs + expiresIn * 1000).toISOString()
}

export function isTokenExpired(
  expiresAt: string | null | undefined,
  nowMs: number,
  skewMs = 60_000
): boolean {
  if (expiresAt === null || expiresAt === undefined || expiresAt === '') return false
  const at = Date.parse(expiresAt)
  if (!Number.isFinite(at)) return false
  return at - skewMs <= nowMs
}

export function isAuthError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()

  if (lower.includes('authentication failed')) return true
  if (lower.includes('could not read username')) return true
  if (lower.includes('invalid username or')) return true
  if (lower.includes('bad credentials')) return true
  if (lower.includes('http basic: access denied')) return true
  if (lower.includes('error: 401')) return true
  if (lower.includes('401 unauthorized')) return true
  return false
}

export const SIGN_IN_EXPIRED = 'The GitHub sign-in expired — sign in again'
