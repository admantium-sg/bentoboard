/**
 * The check of a GitHub token.
 *
 * The session cookie and the GitHub token are two halves of the access: a request
 * needs both. The token is checked against GitHub, but not on every request — the
 * result is cached for a short time.
 */

/** Why a token is not usable any more. */
export type TokenFailure = 'missing' | 'expired' | 'revoked'

export interface TokenCheck {
  ok: boolean
  /** Set when the token is not usable. */
  reason?: TokenFailure
  /** What the user is told. */
  message?: string
  /**
   * The token is proven dead — the local auth data of the login can be deleted.
   *
   * A 401 of GitHub proves it, a 403 does not: that one can be a rate limit or a
   * restriction of the organisation. `undefined` means proven.
   */
  definitive?: boolean
}

export interface TokenCheckOptions {
  /** The current time in milliseconds. */
  now?: number
  /** ISO date when the token runs out, empty when it does not expire. */
  expiresAt?: string | null
  /** The fetch used for GitHub. */
  fetchImpl?: typeof fetch
  /** How long a result is kept, in milliseconds. */
  ttlMs?: number
}

/** How long the result of a check is kept. */
export const TOKEN_CHECK_TTL_MS = 5 * 60 * 1000

const PROFILE_ENDPOINT = 'https://api.github.com/user'

export const TOKEN_MESSAGES: Record<TokenFailure, string> = {
  missing: 'No GitHub sign-in — sign in again',
  expired: 'The GitHub sign-in expired — sign in again',
  revoked: 'The GitHub sign-in was revoked — sign in again',
}

/** The message of a refusal that proves nothing. */
export const TOKEN_REFUSED_MESSAGE = 'The GitHub sign-in was refused — sign in again'

interface CachedCheck {
  checkedAt: number
  result: TokenCheck
}

const cache = new Map<string, CachedCheck>()

/** The check of the token, replaceable for the tests. */
export type TokenChecker = (token: string, options: TokenCheckOptions) => Promise<TokenCheck>

/**
 * The check of a token against GitHub.
 *
 * Exported for the tests: a 401 proves that the token is dead, a 403 proves nothing.
 */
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
      // A 403 proves nothing: it can be a rate limit or a restriction. The request is
      // rejected, the local data stays.
      return { ok: false, reason: 'revoked', message: TOKEN_REFUSED_MESSAGE, definitive: false }
    }
    if (!response.ok) return { ok: true }
    return { ok: true }
  } catch {
    // GitHub cannot be reached: the token is not proven wrong, so the request goes on.
    return { ok: true }
  }
}

let checker: TokenChecker = githubTokenCheck

/** A different check, used by the tests. */
export function setTokenChecker(next: TokenChecker): void {
  checker = next
}

/** The cache is empty — the next check asks GitHub again. */
export function clearTokenCheckCache(): void {
  cache.clear()
}

/**
 * The check of a token, cached.
 *
 * A token with a known lifetime that ran out is expired without a call. A token
 * without a lifetime is checked against GitHub, the result is kept for a short time.
 */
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
  // A token that GitHub rejected stays rejected, a token that GitHub accepted keeps
  // its result for the same time.
  cache.set(token, { checkedAt: now, result })
  return result
}
