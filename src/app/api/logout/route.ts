import { NextResponse, type NextRequest } from 'next/server'
import 'server-only'

import { clearLogin } from '@/lib/auth/cleanup'
import { authCookie, authStore, SESSION_COOKIE, STATE_COOKIE } from '@/lib/auth/github'
import { sessionUser } from '@/lib/auth/session-request'
import { loadConfig } from '@/lib/git/config'

/**
 * The logout.
 * POST /api/logout
 *
 * All the local auth data of the login is deleted: the sessions, the encrypted GitHub
 * token, the connection record and the checkout. The browser goes back to the start
 * page. The Settings button calls this route, so both ways out clean up the same way.
 */
export async function POST(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)

  const { user } = await sessionUser(request, store)
  // The logout works everywhere: every session of the login is gone, a stolen cookie
  // does not work any more.
  const removed = user === null ? [] : await clearLogin(store, config.stateDir, user.login)

  const wantsJson = request.headers.get('accept')?.includes('application/json') ?? false
  const response = wantsJson
    ? NextResponse.json({ success: true, removed })
    : NextResponse.redirect(new URL('/', config.appOrigin), { status: 302 })
  response.cookies.set(SESSION_COOKIE, '', authCookie(0, 'strict'))
  response.cookies.set(STATE_COOKIE, '', authCookie(0))
  return response
}
