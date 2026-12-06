import { NextResponse, type NextRequest } from 'next/server'

import { authStore } from '@/lib/auth/github'
import { sessionUser, unauthorizedResponse } from '@/lib/auth/session-request'
import { listGitHubRepositories } from '@/lib/github/repos'
import { loadConfig } from '@/lib/git/config'

export async function GET(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)
  const { user, failure } = await sessionUser(request, store)
  if (user === null) return unauthorizedResponse(failure)

  const connection = await store.getConnection(user.login)
  if (connection === null) {
    return NextResponse.json({ error: 'GitHub authorization required' }, { status: 409 })
  }

  try {
    const repositories = await listGitHubRepositories({
      token: connection.githubToken,
    })
    return NextResponse.json(repositories)
  } catch {
    return NextResponse.json({ error: 'Could not list GitHub repositories' }, { status: 502 })
  }
}
