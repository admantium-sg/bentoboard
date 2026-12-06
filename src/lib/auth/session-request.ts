import 'server-only'

import { NextResponse, type NextRequest } from 'next/server'

import { clearCredentials } from './cleanup'
import { authStore, SESSION_COOKIE } from './github'
import { signInRequiredHeaders } from './signin'
import type { SessionState, UserProfile } from './session-store'

/** Why a request has no user. */
export type SessionFailure = 'missing' | 'expired' | 'superseded'

/** The part of the store a session lookup needs. */
export interface SessionStore {
  /** The user of a session, null when the session is over. */
  userForToken(raw: string): Promise<UserProfile | null>
  /** The state of a session: it ran out, or a newer sign-in replaced it. */
  sessionState?(raw: string): Promise<SessionState | null>
  /** A session is dropped. */
  deleteSession?(raw: string): Promise<void>
  /** All the local auth data of a login is deleted. */
  deleteAuthData(login: string): Promise<void>
}

export interface SessionResult {
  user: UserProfile | null
  /** Set when the request has no user. */
  failure?: SessionFailure
}

/**
 * The user of the session cookie of a request.
 *
 * A session that ran out ends the local auth data of its login: the sessions, the
 * token and the connection record are deleted, the checkout stays. A session that a
 * newer sign-in replaced only loses the stale cookie — the credentials of the active
 * sign-in stay untouched.
 */
export async function sessionUser(
  request: NextRequest,
  store: SessionStore = authStore()
): Promise<SessionResult> {
  const raw = request.cookies.get(SESSION_COOKIE)?.value
  if (raw === undefined) return { user: null, failure: 'missing' }

  const state = await store.sessionState?.(raw)
  if (state !== undefined && state !== null) {
    if (state.expired) {
      await clearCredentials(store, state.login)
      return { user: null, failure: 'expired' }
    }
    if (state.superseded) {
      await store.deleteSession?.(raw)
      return { user: null, failure: 'superseded' }
    }
  }

  const user = await store.userForToken(raw)
  if (user === null) return { user: null, failure: 'missing' }
  return { user }
}

/**
 * The answer of a request without a valid session.
 *
 * A session that ran out asks for a new sign-in: the client sends the browser back
 * to the start page. A request without a session at all stays quiet — the connect
 * page asks for the repositories before the user signed in.
 */
export function unauthorizedResponse(failure?: SessionFailure): NextResponse {
  const headers =
    failure === 'expired' || failure === 'superseded' ? signInRequiredHeaders() : undefined
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
}
