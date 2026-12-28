import { NextResponse, type NextRequest } from 'next/server'
import 'server-only'

import { clearLogin } from '@/lib/auth/cleanup'
import { authCookie, authStore, SESSION_COOKIE, STATE_COOKIE } from '@/lib/auth/github'
import { sessionUser } from '@/lib/auth/session-request'
import { loadConfig } from '@/lib/git/config'

export async function POST(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)

  const { user } = await sessionUser(request, store)
  const removed = user === null ? [] : await clearLogin(store, config.stateDir, user.login)

  const wantsJson = request.headers.get('accept')?.includes('application/json') ?? false
  const response = wantsJson
    ? NextResponse.json({ success: true, removed })
    : NextResponse.redirect(new URL('/', config.appOrigin), { status: 302 })
  response.cookies.set(SESSION_COOKIE, '', authCookie(0, 'strict'))
  response.cookies.set(STATE_COOKIE, '', authCookie(0))
  return response
}
