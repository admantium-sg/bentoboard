import { NextResponse } from 'next/server'

import { authStore } from './auth/github'
import { resolveGitHubToken } from './auth/resolve'
import { signInRequiredHeaders } from './auth/signin'
import { checkGitHubToken } from './auth/token-check'
import { loadConfig } from './git/config'
import type { PublishTarget } from './git/publish'
import { makeGitEnv } from './git/repo'
import { loginDirFor } from './git/state'

export interface WorkspaceLookup {
  userForToken(raw: string): Promise<{ login: string } | null>
  getConnection(login: string): Promise<{
    repoPath: string
    defaultBranch?: string
    githubToken?: string
    tokenExpiresAt?: string | null
    refreshToken?: string
  } | null>
  deleteSession?(raw: string): Promise<void>
  sessionState?(
    raw: string
  ): Promise<{ login: string; expired: boolean; superseded: boolean } | null>
  deleteAuthData?(login: string): Promise<void>
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function httpErrorResponse(error: HttpError): NextResponse {
  const headers = error.status === 401 ? signInRequiredHeaders() : undefined
  return NextResponse.json({ error: error.message }, { status: error.status, headers })
}

const SESSION_COOKIE = 'bb_session'

let currentLookup: WorkspaceLookup | undefined

export function setWorkspaceLookup(lookup: WorkspaceLookup): void {
  currentLookup = lookup
}

function sessionToken(request: Request): string | null {
  const cookies = request.headers.get('cookie')
  if (cookies === null) return null

  const session = cookies
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))

  return session === undefined ? null : session.slice(SESSION_COOKIE.length + 1) || null
}

export async function workspaceForRequest(request: Request): Promise<string> {
  const workspace = await workspaceGitForRequest(request)
  return workspace.repo.dir
}

export type WorkspaceGit = PublishTarget

export async function workspaceGitForRequest(request: Request): Promise<WorkspaceGit> {
  const config = loadConfig()

  const raw = sessionToken(request)
  if (raw === null) throw new HttpError(401, `Missing ${SESSION_COOKIE} cookie`)

  const lookup: WorkspaceLookup = currentLookup ?? authStore(config)
  const user = await lookup.userForToken(raw)
  if (user === null) {
    const state = await lookup.sessionState?.(raw)
    if (state !== undefined && state !== null && state.expired && !state.superseded) {
      await lookup.deleteAuthData?.(state.login)
    }
    throw new HttpError(401, 'The session ended — sign in again')
  }

  const connection = await lookup.getConnection(user.login)
  if (connection === null || connection.repoPath === '') {
    throw new HttpError(409, 'No GitHub repository is connected')
  }

  const token = connection.githubToken ?? ''
  const branch = connection.defaultBranch ?? ''
  const stateDir = config.stateDir

  const resolution = await resolveGitHubToken(user.login, {
    token,
    expiresAt: connection.tokenExpiresAt ?? null,
    refreshToken: connection.refreshToken ?? '',
  })
  const resolved = resolution.token

  const check = await checkGitHubToken(resolved, {
    expiresAt: resolution.expiresAt,
  })
  if (!check.ok) {
    await lookup.deleteSession?.(raw)
    if (check.definitive !== false) await lookup.deleteAuthData?.(user.login)
    throw new HttpError(401, check.message ?? 'The GitHub sign-in expired — sign in again')
  }

  return {
    repo: {
      dir: connection.repoPath,
      env: makeGitEnv(resolved, 'oauth2', loginDirFor(stateDir, user.login)),
    },
    branch,
    token: resolved,
    login: user.login,
    stateDir,
    tokenExpiresAt: connection.tokenExpiresAt ?? null,
    refreshToken: connection.refreshToken ?? '',
  }
}
