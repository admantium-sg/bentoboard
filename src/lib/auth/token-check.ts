
export type TokenFailure = 'missing' | 'expired' | 'revoked'

export interface TokenCheck {
  ok: boolean
  reason?: TokenFailure
  message?: string
  definitive?: boolean
}

export interface TokenCheckOptions {
  now?: number
  expiresAt?: string | null
  fetchImpl?: typeof fetch
  ttlMs?: number
}

export const TOKEN_CHECK_TTL_MS = 5 * 60 * 1000

const PROFILE_ENDPOINT = 'https://api.github.com/user'

export const TOKEN_MESSAGES: Record<TokenFailure, string> = {
  missing: 'No GitHub sign-in — sign in again',
  expired: 'The GitHub sign-in expired — sign in again',
  revoked: 'The GitHub sign-in was revoked — sign in again',
}

export const TOKEN_REFUSED_MESSAGE = 'The GitHub sign-in was refused — sign in again'

interface CachedCheck {
  checkedAt: number
  result: TokenCheck
}

const cache = new Map<string, CachedCheck>()

export type TokenChecker = (token: string, options: TokenCheckOptions) => Promise<TokenCheck>

export async function githubTokenCheck(
  token: string,
  options: TokenCheckOptions
): Promise<TokenCheck> {
  const fetchImpl = options.fetchImpl ?? fetch
  try {
    const response = await fetchImpl(PROFILE_ENDPOINT, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
      },
    })
    if (response.status === 401) {
      return { ok: false, reason: 'revoked', message: TOKEN_MESSAGES.revoked, definitive: true }
    }
    if (response.status === 403) {
      return { ok: false, reason: 'revoked', message: TOKEN_REFUSED_MESSAGE, definitive: false }
    }
    if (!response.ok) return { ok: true }
    return { ok: true }
  } catch {
    return { ok: true }
  }
}

let checker: TokenChecker = githubTokenCheck

export function setTokenChecker(next: TokenChecker): void {
  checker = next
}

export function clearTokenCheckCache(): void {
  cache.clear()
}

export async function checkGitHubToken(
  token: string,
  options: TokenCheckOptions = {}
): Promise<TokenCheck> {
  if (token === '') {
    return { ok: false, reason: 'missing', message: TOKEN_MESSAGES.missing, definitive: true }
  }

  const now = options.now ?? Date.now()
  const expiresAt = options.expiresAt ?? null
  if (expiresAt !== null && expiresAt !== '') {
    const end = Date.parse(expiresAt)
    if (Number.isFinite(end) && end <= now) {
      return { ok: false, reason: 'expired', message: TOKEN_MESSAGES.expired, definitive: true }
    }
  }

  const ttl = options.ttlMs ?? TOKEN_CHECK_TTL_MS
  const cached = cache.get(token)
  if (cached !== undefined && now - cached.checkedAt < ttl) return cached.result

  const result = await checker(token, options)
  cache.set(token, { checkedAt: now, result })
  return result
}
