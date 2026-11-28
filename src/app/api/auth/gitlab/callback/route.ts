import { NextResponse, type NextRequest } from 'next/server'

import {
  authCookie,
  authStore,
  SESSION_COOKIE,
  STATE_COOKIE,
} from '@/lib/auth/github'
import { fetchGitLabToken } from '@/lib/auth/gitlab'
import { loadConfig } from '@/lib/git/config'

function authError(request: NextRequest, clearState = false) {
  const response = NextResponse.redirect(new URL('/?auth=error', request.url), { status: 302 })
  if (clearState) response.cookies.set(STATE_COOKIE, '', authCookie(0))
  return response
}

export async function GET(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'gitlab') return authError(request)

  const state = request.nextUrl.searchParams.get('state')
  const code = request.nextUrl.searchParams.get('code')
  const cookieState = request.cookies.get(STATE_COOKIE)?.value
  if (state === null || code === null || cookieState === undefined || state !== cookieState) {
    return authError(request)
  }

  const store = authStore(config)
  const session = request.cookies.get(SESSION_COOKIE)?.value
  const user = session === undefined ? null : await store.userForToken(session)
  if (user === null) return authError(request, true)
  if (!(await store.consumeState(state))) return authError(request, true)

  try {
    const token = await fetchGitLabToken({
      code,
      clientId: config.gitlabClientId,
      clientSecret: config.gitlabClientSecret,
      redirectUri: new URL('/api/auth/gitlab/callback', config.appOrigin).toString(),
      baseUrl: config.gitlabUrl,
    })
    const existing = await store.getConnection(user.login)
    await store.saveConnection(user.login, {
      gitlabProjectId: existing?.gitlabProjectId ?? 0,
      projectPath: existing?.projectPath ?? '',
      defaultBranch: existing?.defaultBranch ?? '',
      repoPath: existing?.repoPath ?? '',
      gitlabToken: token,
    })
    const response = NextResponse.redirect(new URL('/connect', request.url), { status: 302 })
    response.cookies.set(STATE_COOKIE, '', authCookie(0))
    return response
  } catch {
    return authError(request, true)
  }
}
