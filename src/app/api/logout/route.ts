import { NextResponse, type NextRequest } from 'next/server'

import { authCookie, authStore, SESSION_COOKIE, STATE_COOKIE } from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'

export async function POST(request: NextRequest) {
  const config = loadConfig()
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (token !== undefined) {
    const store = authStore(config)
    const user = await store.userForToken(token)
    // The logout works everywhere: every session of the login is gone, a stolen
    // cookie does not work any more.
    if (user !== null) await store.deleteSessionsOfLogin(user.login)
    else await store.deleteSession(token)
  }

  const response = NextResponse.redirect(new URL('/', config.appOrigin), { status: 302 })
  response.cookies.set(SESSION_COOKIE, '', authCookie(0, 'strict'))
  response.cookies.set(STATE_COOKIE, '', authCookie(0))
  return response
}
