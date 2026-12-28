import 'server-only'

import { NextResponse, type NextRequest } from 'next/server'

import { clearCredentials } from './cleanup'
import { authStore, SESSION_COOKIE } from './github'
import { signInRequiredHeaders } from './signin'
import type { SessionState, UserProfile } from './session-store'

export type SessionFailure = 'missing' | 'expired' | 'superseded'

export interface SessionStore {
  userForToken(raw: string): Promise<UserProfile | null>
  sessionState?(raw: string): Promise<SessionState | null>
  deleteSession?(raw: string): Promise<void>
  deleteAuthData(login: string): Promise<void>
}

export interface SessionResult {
  user: UserProfile | null
  failure?: SessionFailure
}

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

export function unauthorizedResponse(failure?: SessionFailure): NextResponse {
  const headers =
    failure === 'expired' || failure === 'superseded' ? signInRequiredHeaders() : undefined
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
}
