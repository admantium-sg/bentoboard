import { NextResponse, type NextRequest } from 'next/server'

import { authStore, SESSION_COOKIE } from '@/lib/auth/github'
import { listGitLabProjects } from '@/lib/auth/gitlab'
import { loadConfig } from '@/lib/git/config'
import { getConnectStatus, isConnecting, startConnect } from '@/lib/git/connect'

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function POST(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'gitlab') return unauthorized()

  const session = request.cookies.get(SESSION_COOKIE)?.value
  if (session === undefined) return unauthorized()

  const store = authStore(config)
  const user = await store.userForToken(session)
  if (user === null) return unauthorized()

  const payload: unknown = await request.json().catch(() => null)
  if (
    !isRecord(payload) ||
    typeof payload.projectId !== 'number' ||
    !Number.isInteger(payload.projectId)
  ) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }
  const projectId = payload.projectId

  const connection = await store.getConnection(user.login)
  if (connection === null) {
    return NextResponse.json({ error: 'GitLab authorization required' }, { status: 409 })
  }
  if (isConnecting(user.login)) {
    return NextResponse.json({ error: 'A connect job is already running' }, { status: 409 })
  }

  try {
    const projects = await listGitLabProjects({
      token: connection.gitlabToken,
      baseUrl: config.gitlabUrl,
    })
    const project = projects.find((item) => item.id === projectId)
    if (project === undefined) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    void startConnect({
      login: user.login,
      projectId,
      projectPath: project.path_with_namespace,
      defaultBranch: project.default_branch,
      token: connection.gitlabToken,
      stateDir: config.stateDir,
      gitlabUrl: config.gitlabUrl,
    }, store)
  } catch {
    return NextResponse.json({ error: 'Could not list GitLab projects' }, { status: 502 })
  }

  return NextResponse.json(getConnectStatus(user.login), { status: 202 })
}
