import { NextResponse, type NextRequest } from 'next/server'

import { authStore, SESSION_COOKIE } from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'
import { getConnectStatus, isConnecting, startConnect } from '@/lib/git/connect'
import { listGitHubRepositories } from '@/lib/github/repos'

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function POST(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'github') return unauthorized()

  const session = request.cookies.get(SESSION_COOKIE)?.value
  if (session === undefined) return unauthorized()

  const store = authStore(config)
  const user = await store.userForToken(session)
  if (user === null) return unauthorized()

  const payload: unknown = await request.json().catch(() => null)
  if (!isRecord(payload) || typeof payload.repoId !== 'number' || !Number.isInteger(payload.repoId)) {
    return NextResponse.json({ error: 'Invalid repository id' }, { status: 400 })
  }
  const repoId = payload.repoId

  const connection = await store.getConnection(user.login)
  if (connection === null) {
    return NextResponse.json({ error: 'GitHub authorization required' }, { status: 409 })
  }
  if (isConnecting(user.login)) {
    return NextResponse.json({ error: 'A connect job is already running' }, { status: 409 })
  }

  try {
    const repositories = await listGitHubRepositories({
      token: connection.githubToken,
      baseUrl: config.githubUrl,
    })
    const repository = repositories.find((item) => item.id === repoId)
    if (repository === undefined) {
      return NextResponse.json({ error: 'Repository not found' }, { status: 404 })
    }

    void startConnect({
      login: user.login,
      repoId,
      repoFullName: repository.fullName,
      defaultBranch: repository.defaultBranch,
      token: connection.githubToken,
      stateDir: config.stateDir,
    }, store)
  } catch {
    return NextResponse.json({ error: 'Could not list GitHub repositories' }, { status: 502 })
  }

  return NextResponse.json(getConnectStatus(user.login), { status: 202 })
}
