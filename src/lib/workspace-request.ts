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
const LOOKUP_ERROR = 'GitLab workspace lookup is not configured; call setWorkspaceLookup with an AuthStore-backed lookup'

async function unwiredLookup(): Promise<never> {
  throw new HttpError(500, LOOKUP_ERROR)
}

let currentLookup: WorkspaceLookup = {
  userForToken: unwiredLookup,
  getConnection: unwiredLookup,
}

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

  const user = await currentLookup.userForToken(raw)
  if (user === null) throw new HttpError(401, 'Invalid session')

  const connection = await currentLookup.getConnection(user.login)
  if (connection === null) throw new HttpError(409, 'No GitLab repository is connected')

  return connection.repoPath
}
