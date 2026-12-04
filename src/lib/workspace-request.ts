import { authStore } from './auth/github'
import { loadConfig } from './git/config'
import type { PublishTarget } from './git/publish'
import { makeGitEnv } from './git/repo'
import { stateDirForRepo } from './git/state'

export interface WorkspaceLookup {
  userForToken(raw: string): Promise<{ login: string } | null>
  getConnection(login: string): Promise<{
    repoPath: string
    defaultBranch?: string
    githubToken?: string
  } | null>
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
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

  const lookup = currentLookup ?? authStore(config)
  const user = await lookup.userForToken(raw)
  if (user === null) throw new HttpError(401, 'Invalid session')

  const connection = await lookup.getConnection(user.login)
  // A stored connection without a repository path means no project was chosen yet.
  // Falling back to an empty path would make the server's own folder the workspace.
  if (connection === null || connection.repoPath === '') {
    throw new HttpError(409, 'No GitHub repository is connected')
  }

  const token = connection.githubToken ?? ''
  const branch = connection.defaultBranch ?? ''
  const stateDir = stateDirForRepo(connection.repoPath)

  return {
    repo: {
      dir: connection.repoPath,
      env: token === '' ? process.env : makeGitEnv(token, 'oauth2', stateDir),
    },
    branch,
    token,
    login: user.login,
    stateDir,
  }
}
