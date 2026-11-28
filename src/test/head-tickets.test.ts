import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitLabConfig } from '../lib/git/config'
import { cloneProject } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-head-tickets-secret-987'
const TICKET = '# DEMO-001 One\n\n## Tasks\n- [ ] Work\n'

let root: string
let repoDir: string
let savedStateDir: string | undefined
let ticketsRoute: typeof import('../app/api/kanban/tickets/route')
let statsRoute: typeof import('../app/api/kanban/stats/route')
let ticketRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

function apiRequest(url: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: { cookie: 'bb_session=token' },
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-head-tickets-'))
  repoDir = path.join(root, 'repo')
  const remoteDir = path.join(root, 'remote.git')
  const seedDir = path.join(root, 'seed')
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  const ticketPath = path.join(seedDir, 'kanban', 'demo', 'backlog', 'DEMO-001-one.md')
  await mkdir(path.dirname(ticketPath), { recursive: true })
  await writeFile(ticketPath, TICKET, 'utf8')
  await git(['add', '--', '.'], seedDir)
  await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'], seedDir)
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)
  await cloneProject({ dir: repoDir, remoteUrl: `file://${remoteDir}`, branch: 'main', token: TOKEN })

  ticketsRoute = await import('../app/api/kanban/tickets/route')
  statsRoute = await import('../app/api/kanban/stats/route')
  ticketRoute = await import('../app/api/kanban/ticket/[project]/[id]/route')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.clearAllMocks()
  const config: GitLabConfig = {
    kind: 'gitlab',
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    gitlabClientId: 'gitlab-client',
    gitlabClientSecret: 'gitlab-secret',
    gitlabUrl: 'https://gitlab.com',
    stateDir: path.join(root, 'state'),
    pushIntervalMs: 300000,
  }
  vi.mocked(loadConfig).mockReturnValue(config)
  setWorkspaceLookup({
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: repoDir })),
  })
})

describe('kanban reads without a checkout', () => {
  it('lists tickets from HEAD when the working tree has no folders', async () => {
    const response = await ticketsRoute.GET(apiRequest('/api/kanban/tickets?project=demo'))

    expect(response.status).toBe(200)
    const data: unknown = await response.json()
    expect(data).toMatchObject({
      project: 'demo',
      tickets: [{ id: 'DEMO-001', project: 'demo', phase: 'backlog' }],
    })
    expect(await readdir(repoDir)).toEqual(['.git'])
  })

  it('computes stats from HEAD when the working tree has no folders', async () => {
    const response = await statsRoute.GET(apiRequest('/api/kanban/stats?project=demo'))

    expect(response.status).toBe(200)
    const data: unknown = await response.json()
    expect(data).toMatchObject({ project: 'demo', stats: { total: 1, byPhase: { backlog: 1 } } })
    expect(await readdir(repoDir)).toEqual(['.git'])
  })

  it('opens a ticket from HEAD when the working tree has no folders', async () => {
    const response = await ticketRoute.GET(
      apiRequest('/api/kanban/ticket/demo/DEMO-001'),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(200)
    const data: unknown = await response.json()
    expect(data).toMatchObject({
      id: 'DEMO-001',
      ticket: { id: 'DEMO-001', project: 'demo', phase: 'backlog' },
    })
    expect(await readdir(repoDir)).toEqual(['.git'])
  })
})
