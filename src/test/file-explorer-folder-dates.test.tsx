import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/file-explorer/alpha',
  useRouter: () => ({ push: vi.fn() }),
}))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { setWorkspaceLookup } from '../lib/workspace-request'
import { formatRelativeTime } from '../lib/utils'
import { NO_TIMESTAMP } from '../lib/format-date'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)

let root: string
let repoDir: string
let savedStateDir: string | undefined

let explorerRoute: typeof import('../app/api/fs/file-explorer/route')

async function git(args: string[], cwd: string, date?: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    ...(date === undefined
      ? {}
      : { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }),
  })
  return stdout
}

async function commitFile(name: string, content: string, date: string): Promise<void> {
  const fullPath = path.join(repoDir, name)
  await mkdir(path.dirname(fullPath), { recursive: true })
  await writeFile(fullPath, content)
  await git(['add', '--', name], repoDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', `docs: add ${name}`],
    repoDir,
    date
  )
}

function apiRequest(url: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: { cookie: 'bb_session=token' },
  })
}

interface Entry {
  name: string
  path: string
  type: 'file' | 'directory'
  modifiedAt?: string
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-folder-dates-'))
  repoDir = path.join(root, 'repo')

  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  await mkdir(repoDir, { recursive: true })
  await git(['init', '--initial-branch=main'], repoDir)
  await commitFile('alpha/a.md', '# A\n', '2026-01-01T00:00:00+00:00')
  await commitFile('beta/b.md', '# B\n', '2026-02-01T00:00:00+00:00')
  await commitFile('root.md', '# Root\n', '2026-03-01T00:00:00+00:00')

  explorerRoute = await import('../app/api/fs/file-explorer/route')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.clearAllMocks()
  const config: GitHubConfig = {
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    stateDir: path.join(root, 'state'),
    pushIntervalMs: 300000,
  }
  vi.mocked(loadConfig).mockReturnValue(config)
  setWorkspaceLookup({
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: repoDir, githubToken: 'gh-token' })),
  })
})

describe('the date of a folder of the file explorer', () => {
  it('gives every folder no date and keeps the date of the file', async () => {
    const response = await explorerRoute.GET(apiRequest('/api/fs/file-explorer?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { entries: Entry[] }
    const entries = new Map(data.entries.map((entry) => [entry.path, entry]))

    expect(entries.get('alpha')?.type).toBe('directory')
    expect(entries.get('alpha')?.modifiedAt).toBeUndefined()
    expect(entries.get('beta')?.type).toBe('directory')
    expect(entries.get('beta')?.modifiedAt).toBeUndefined()
    expect(entries.get('root.md')?.modifiedAt).toBe('2026-03-01T00:00:00.000Z')
  })

  it('keeps the date of the file in a folder', async () => {
    const response = await explorerRoute.GET(apiRequest('/api/fs/file-explorer?path=alpha'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { entries: Entry[] }
    const entries = new Map(data.entries.map((entry) => [entry.path, entry]))

    expect(entries.get('alpha/a.md')?.modifiedAt).toBe('2026-01-01T00:00:00.000Z')
  })
})

describe('the view of the file explorer', () => {
  it('shows the placeholder for a folder and the date of the file', async () => {
    const { createElement } = await import('react')
    const { cleanup, render, screen } = await import('@testing-library/react')

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/leave-tracker/')) {
        return new Response(JSON.stringify({ entries: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(
        JSON.stringify({
          entries: [
            { name: 'alpha', path: 'alpha', type: 'directory' },
            {
              name: 'note.md',
              path: 'alpha/note.md',
              type: 'file',
              size: 12,
              modifiedAt: '2020-01-02T12:00:00.000Z',
            },
            {
              name: 'undated.md',
              path: 'alpha/undated.md',
              type: 'file',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: FileExplorerPage } = await import('../app/(app)/file-explorer/[...path]/page')
    render(createElement(FileExplorerPage))

    expect(await screen.findAllByText(NO_TIMESTAMP)).toHaveLength(2)
    expect(screen.getByText(formatRelativeTime('2020-01-02T12:00:00.000Z'))).toBeTruthy()

    cleanup()
    vi.unstubAllGlobals()
  })
})
