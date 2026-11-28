import { NextResponse, type NextRequest } from 'next/server'

import {
  authCookie,
  authStore,
  STATE_COOKIE,
  STATE_MAX_AGE,
} from '@/lib/auth/github'
import { gitlabAuthorizeUrl } from '@/lib/auth/gitlab'
import { loadConfig } from '@/lib/git/config'

export async function GET(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'gitlab') {
    return NextResponse.redirect(new URL('/inbox', request.url), { status: 302 })
  }

  // bb_oauth_state is shared; refuse a pending state so the GitHub callback still works.
  if (request.cookies.has(STATE_COOKIE)) {
    return NextResponse.json({ error: 'Finish the pending sign-in first' }, { status: 409 })
  }

  const state = await authStore(config).createState()
  const response = NextResponse.redirect(gitlabAuthorizeUrl({
    baseUrl: config.gitlabUrl,
    clientId: config.gitlabClientId,
    redirectUri: new URL('/api/auth/gitlab/callback', config.appOrigin).toString(),
    state,
  }), { status: 302 })
  response.cookies.set(STATE_COOKIE, state, authCookie(STATE_MAX_AGE))
  return response
}
