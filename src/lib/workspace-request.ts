import { authStore } from './auth/github'
import { loadConfig } from './git/config'

export interface WorkspaceLookup {
  userForToken(raw: string): Promise<{ login: string } | null>
  getConnection(login: string): Promise<{ repoPath: string } | null>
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
  const config = loadConfig()
  if (config.kind === 'local') return config.workspaceFolder

  const raw = sessionToken(request)
  if (raw === null) throw new HttpError(401, `Missing ${SESSION_COOKIE} cookie`)

  const lookup = currentLookup ?? authStore(config)
  const user = await lookup.userForToken(raw)
  if (user === null) throw new HttpError(401, 'Invalid session')

  const connection = await lookup.getConnection(user.login)
  // A stored connection without a repository path means no project was chosen yet.
  // Falling back to an empty path would make the server's own folder the workspace.
  if (connection === null || connection.repoPath === '') {
    throw new HttpError(409, 'No GitLab repository is connected')
  }

  return connection.repoPath
}
