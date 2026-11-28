import 'server-only'

const AUTHORIZE_PATH = '/oauth/authorize'
const TOKEN_PATH = '/oauth/token'
const PROJECTS_PATH = '/api/v4/projects'
const SCOPE = 'read_api read_repository write_repository'

export interface GitLabProject {
  id: number
  path_with_namespace: string
  name: string
  default_branch: string
  web_url: string
}

export function gitlabAuthorizeUrl(input: {
  baseUrl: string
  clientId: string
  redirectUri: string
  state: string
}): string {
  const url = new URL(`${input.baseUrl.replace(/\/$/, '')}${AUTHORIZE_PATH}`)
  url.searchParams.set('client_id', input.clientId)
  url.searchParams.set('redirect_uri', input.redirectUri)
  url.searchParams.set('scope', SCOPE)
  url.searchParams.set('state', input.state)
  return url.toString().replace(/\+/g, '%20')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseProject(value: unknown): GitLabProject | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isInteger(value.id) ||
    typeof value.path_with_namespace !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.web_url !== 'string'
  ) {
    return null
  }

  return {
    id: value.id,
    path_with_namespace: value.path_with_namespace,
    name: value.name,
    default_branch: typeof value.default_branch === 'string' && value.default_branch.trim() !== ''
      ? value.default_branch
      : 'main',
    web_url: value.web_url,
  }
}

export async function fetchGitLabToken(input: {
  code: string
  clientId: string
  clientSecret: string
  redirectUri: string
  baseUrl: string
  fetchImpl?: typeof fetch
}): Promise<string> {
  const fetchImpl = input.fetchImpl ?? fetch
  const response = await fetchImpl(`${input.baseUrl.replace(/\/$/, '')}${TOKEN_PATH}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: input.clientId,
      client_secret: input.clientSecret,
      code: input.code,
      redirect_uri: input.redirectUri,
    }),
  })
  if (!response.ok) throw new Error('GitLab token exchange failed')

  const payload: unknown = await response.json()
  if (!isRecord(payload) || typeof payload.access_token !== 'string') {
    throw new Error('GitLab token exchange returned no token')
  }
  return payload.access_token
}

export async function listGitLabProjects(input: {
  token: string
  baseUrl: string
  fetchImpl?: typeof fetch
}): Promise<GitLabProject[]> {
  const fetchImpl = input.fetchImpl ?? fetch
  const endpoint = `${input.baseUrl.replace(/\/$/, '')}${PROJECTS_PATH}`
  const projects: GitLabProject[] = []
  let page = 1

  while (true) {
    const response = await fetchImpl(`${endpoint}?per_page=100&page=${page}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${input.token}`,
      },
    })
    if (!response.ok) throw new Error('GitLab project list failed')

    const payload: unknown = await response.json()
    if (!Array.isArray(payload)) throw new Error('GitLab project list is not an array')

    for (const item of payload) {
      const project = parseProject(item)
      if (project === null) throw new Error('Invalid GitLab project')
      projects.push(project)
    }

    const next = response.headers.get('x-next-page')
    if (next === null || next === '') break
    page = Number(next)
    if (!Number.isInteger(page) || page <= 0) throw new Error('Invalid GitLab project pagination')
  }

  return projects
}
