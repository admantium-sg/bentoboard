import 'server-only'

const REPOS_PATH = '/user/repos'

export interface GitHubRepository {
  id: number
  fullName: string
  name: string
  defaultBranch: string
  htmlUrl: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseRepository(value: unknown): GitHubRepository | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isInteger(value.id) ||
    typeof value.full_name !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.html_url !== 'string'
  ) {
    return null
  }

  return {
    id: value.id,
    fullName: value.full_name,
    name: value.name,
    defaultBranch: typeof value.default_branch === 'string' && value.default_branch.trim() !== ''
      ? value.default_branch
      : 'main',
    htmlUrl: value.html_url,
  }
}

export async function listGitHubRepositories(input: {
  token: string
  baseUrl?: string
  fetchImpl?: typeof fetch
}): Promise<GitHubRepository[]> {
  const baseUrl = input.baseUrl ?? 'https://api.github.com'
  const endpoint = `${baseUrl.replace(/\/+$/, '')}${REPOS_PATH}`
  if (!endpoint.startsWith('https://')) throw new Error('GitHub API URL must use HTTPS')

  const fetchImpl = input.fetchImpl ?? fetch
  const repositories: GitHubRepository[] = []
  let page = 1

  while (true) {
    const response = await fetchImpl(`${endpoint}?per_page=100&page=${page}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${input.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    })
    if (!response.ok) throw new Error('GitHub repository list failed')

    const payload: unknown = await response.json()
    if (!Array.isArray(payload)) throw new Error('GitHub repository list is not an array')

    for (const item of payload) {
      const repository = parseRepository(item)
      if (repository === null) throw new Error('Invalid GitHub repository')
      repositories.push(repository)
    }

    if (payload.length < 100) break
    page += 1
  }

  return repositories
}
