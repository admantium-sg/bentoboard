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
    /** ISO date when the GitHub token runs out, empty when it does not expire. */
    tokenExpiresAt?: string | null
    /** The refresh token of GitHub, empty when there is none. */
    refreshToken?: string
  } | null>
  /** The session is dropped, when the token behind it is gone. */
  deleteSession?(raw: string): Promise<void>
  /** The state of a session: it ran out, or a newer sign-in replaced it. */
  sessionState?(
    raw: string
  ): Promise<{ login: string; expired: boolean; superseded: boolean } | null>
  /** All the local auth data of a login is deleted. */
  deleteAuthData?(login: string): Promise<void>
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

/**
 * The answer of a failed request.
 *
 * A 401 asks for a new sign-in: the client sends the browser back to the start page.
 */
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

/** The workspace of a request, with everything the git operations need. */
export type WorkspaceGit = PublishTarget

/**
 * The workspace of the signed-in user, with the branch and the credentials.
 * The push of a write needs them, the credentials never leave the server.
 */
export async function workspaceGitForRequest(request: Request): Promise<WorkspaceGit> {
  const config = loadConfig()

  const raw = sessionToken(request)
  if (raw === null) throw new HttpError(401, `Missing ${SESSION_COOKIE} cookie`)

  const lookup: WorkspaceLookup = currentLookup ?? authStore(config)
  const user = await lookup.userForToken(raw)
  if (user === null) {
    // The session is over. A session that ran out ends the local auth data of its
    // login; a session that a newer sign-in replaced only loses the stale cookie.
    const state = await lookup.sessionState?.(raw)
    if (state !== undefined && state !== null && state.expired && !state.superseded) {
      await lookup.deleteAuthData?.(state.login)
    }
    throw new HttpError(401, 'The session ended — sign in again')
  }

  const connection = await lookup.getConnection(user.login)
  // A stored connection without a repository path means no project was chosen yet.
  // Falling back to an empty path would make the server's own folder the workspace.
  if (connection === null || connection.repoPath === '') {
    throw new HttpError(409, 'No GitHub repository is connected')
  }

  const token = connection.githubToken ?? ''
  const branch = connection.defaultBranch ?? ''
  // The state of the app: the clone lives in it, the askpass script of git goes there.
  const stateDir = config.stateDir

  // A token that ran out while the session was open is refreshed before the write
  // reaches the remote. A token that cannot be refreshed is used as it is: the write
  // stays local and the push names the reason.
  const resolution = await resolveGitHubToken(user.login, {
    token,
    expiresAt: connection.tokenExpiresAt ?? null,
    refreshToken: connection.refreshToken ?? '',
  })
  const resolved = resolution.token

  // The session and the token are two halves of the access: a request without a
  // usable token gets nothing. The session is dropped, the user signs in again.
  const check = await checkGitHubToken(resolved, {
    expiresAt: resolution.expiresAt,
  })
  if (!check.ok) {
    await lookup.deleteSession?.(raw)
    // A token that GitHub proved dead ends the local auth data of the login. A
    // refusal that proves nothing (a 403 of a rate limit) keeps the data.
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
