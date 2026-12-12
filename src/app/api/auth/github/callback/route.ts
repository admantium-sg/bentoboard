import { NextResponse, type NextRequest } from 'next/server'

import {
  authCookie,
  authStore,
  exchangeGitHubCode,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  STATE_COOKIE,
} from '@/lib/auth/github'
import { expiresAtFrom } from '@/lib/auth/github-token'
import { newSignInId } from '@/lib/auth/session-store'
import { loadConfig } from '@/lib/git/config'

function authError(request: NextRequest, origin: string) {
  const response = NextResponse.redirect(new URL('/?auth=error', origin), { status: 302 })
  response.cookies.set(STATE_COOKIE, '', authCookie(0))
  return response
}

export async function GET(request: NextRequest) {
  const config = loadConfig()
  const state = request.nextUrl.searchParams.get('state')
  const code = request.nextUrl.searchParams.get('code')
  const cookieState = request.cookies.get(STATE_COOKIE)?.value
  if (state === null || code === null || cookieState === undefined || state !== cookieState) {
    return authError(request, config.appOrigin)
  }

  const store = authStore(config)
  if (!(await store.consumeState(state))) return authError(request, config.appOrigin)

  try {
    const { profile, token, refreshToken, expiresIn } = await exchangeGitHubCode({
      code,
      clientId: config.githubClientId,
      clientSecret: config.githubClientSecret,
      redirectUri: new URL('/api/auth/github/callback', config.appOrigin).toString(),
    })
    await store.upsertUser(profile)
    // The lifetime of the token is kept with it: a session that outlives the token
    // refreshes it instead of failing every push. The id of the sign-in binds the
    // session to it: a later sign-in ends this session.
    const signInId = newSignInId()
    await store.setGitHubToken(profile.login, token, {
      expiresAt: expiresAtFrom(expiresIn, Date.now()),
      refreshToken: refreshToken !== '' ? refreshToken : null,
      id: signInId,
    })
    const session = await store.createSession(profile.login, signInId)

    // A login that already has a connection record does not need the connect page:
    // the workspace is there. The connect page is for a login without one.
    const connection = await store.getConnection(profile.login)
    const target = connection !== null && connection.repoPath !== '' ? '/inbox' : '/connect'

    const response = NextResponse.redirect(new URL(target, config.appOrigin), { status: 302 })
    response.cookies.set(SESSION_COOKIE, session, authCookie(SESSION_MAX_AGE, 'strict'))
    response.cookies.set(STATE_COOKIE, '', authCookie(0))
    return response
  } catch {
    return authError(request, config.appOrigin)
  }
}
