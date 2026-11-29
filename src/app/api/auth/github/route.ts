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
  if (config.kind !== 'github') {
    return NextResponse.redirect(new URL('/inbox', request.url), { status: 302 })
  }

  // bb_oauth_state is shared; refuse a pending state so the GitHub callback still works.
  if (request.cookies.has(STATE_COOKIE)) {
    return NextResponse.json({ error: 'Finish the pending sign-in first' }, { status: 409 })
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
