import { NextResponse, type NextRequest } from 'next/server'

import { authStore, SESSION_COOKIE } from '@/lib/auth/github'
import { listGitLabProjects } from '@/lib/auth/gitlab'
import { loadConfig } from '@/lib/git/config'

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

export async function GET(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'gitlab') return unauthorized()

  const session = request.cookies.get(SESSION_COOKIE)?.value
  if (session === undefined) return unauthorized()

  const store = authStore(config)
  const user = await store.userForToken(session)
  if (user === null) return unauthorized()

  const connection = await store.getConnection(user.login)
  if (connection === null) {
    return NextResponse.json({ error: 'GitLab authorization required' }, { status: 409 })
  }

  try {
    const projects = await listGitLabProjects({
      token: connection.gitlabToken,
      baseUrl: config.gitlabUrl,
    })
    return NextResponse.json(projects)
  } catch {
    return NextResponse.json({ error: 'Could not list GitLab projects' }, { status: 502 })
  }
}
