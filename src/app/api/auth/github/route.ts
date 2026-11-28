import { NextResponse, type NextRequest } from 'next/server'

import {
  authCookie,
  authStore,
  githubAuthorizeUrl,
  STATE_COOKIE,
  STATE_MAX_AGE,
} from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'

export async function GET(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'gitlab') {
    return NextResponse.redirect(new URL('/inbox', request.url), { status: 302 })
  }

  const state = await authStore(config).createState()
  const response = NextResponse.redirect(githubAuthorizeUrl({
    clientId: config.githubClientId,
    redirectUri: new URL('/api/auth/github/callback', config.appOrigin).toString(),
    state,
  }), { status: 302 })
  response.cookies.set(STATE_COOKIE, state, authCookie(STATE_MAX_AGE))
  return response
}
