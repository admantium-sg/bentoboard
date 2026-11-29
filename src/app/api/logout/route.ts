import { NextResponse, type NextRequest } from 'next/server'

import { authCookie, authStore, SESSION_COOKIE, STATE_COOKIE } from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'

export async function POST(request: NextRequest) {
  const config = loadConfig()
  if (config.kind === 'gitlab') {
    const token = request.cookies.get(SESSION_COOKIE)?.value
    if (token !== undefined) {
      await authStore(config).deleteSession(token)
    }
  }

  const response = NextResponse.redirect(new URL('/', request.url), { status: 302 })
  response.cookies.set(SESSION_COOKIE, '', authCookie(0))
  response.cookies.set(STATE_COOKIE, '', authCookie(0))
  return response
}
