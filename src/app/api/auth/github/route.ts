import { NextResponse, type NextRequest } from 'next/server'

import {
  authCookie,
  authStore,
  githubAuthorizeUrl,
  STATE_COOKIE,
  STATE_MAX_AGE,
} from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'

/**
 * The page of a sign-in that is still pending.
 *
 * A second tab must not silently overwrite the sign-in that is in flight — the
 * callback of that sign-in belongs to it. The page offers the restart instead of
 * a dead end: the user starts over, and the old attempt is dropped.
 */
function pendingSignInPage(): NextResponse {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>BentoBoard — Sign-in pending</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #F0F4F8;
        color: #111827;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      .card {
        max-width: 26rem;
        margin: 1.5rem;
        padding: 2rem;
        text-align: center;
        background: rgba(255, 255, 255, 0.6);
        border: 1px solid rgba(0, 0, 0, 0.07);
        border-radius: 0.75rem;
        box-shadow: 0 2px 20px rgba(0, 0, 0, 0.07);
      }
      h1 { font-size: 1.25rem; margin: 0 0 0.75rem; }
      p { font-size: 0.875rem; color: #4B5563; margin: 0 0 1.5rem; line-height: 1.5; }
      a {
        display: inline-block;
        padding: 0.75rem 1.25rem;
        border-radius: 0.75rem;
        background: #3B82F6;
        color: #F0F4F8;
        font-size: 0.875rem;
        font-weight: 500;
        text-decoration: none;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>A sign-in is already pending</h1>
      <p>
        This browser started a sign-in that was never finished. Start a new one —
        the old attempt is dropped and cannot sign you in.
      </p>
      <a href="/api/auth/github?restart=1">Restart sign-in</a>
    </div>
  </body>
</html>`

  return new NextResponse(html, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })
}

export async function GET(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)
  const cookie = request.cookies.get(STATE_COOKIE)?.value
  // The restart is the explicit way out of a pending sign-in.
  const restart = request.nextUrl.searchParams.get('restart') === '1'

  if (cookie !== undefined) {
    if (restart) {
      // The user asked for a new sign-in: the old state is dropped.
      await store.deleteState(cookie)
    } else {
      const status = await store.stateStatus(cookie)
      if (status === 'live') {
        // A sign-in is in flight. It is not overwritten silently.
        return pendingSignInPage()
      }
      // The attempt was abandoned: the state is stale or unknown. The sign-in
      // starts again and the stale cookie is replaced.
      await store.deleteState(cookie)
    }
  }

  const state = await store.createState()
  const response = NextResponse.redirect(githubAuthorizeUrl({
    clientId: config.githubClientId,
    redirectUri: new URL('/api/auth/github/callback', config.appOrigin).toString(),
    state,
  }), { status: 302 })
  response.cookies.set(STATE_COOKIE, state, authCookie(STATE_MAX_AGE))
  return response
}
