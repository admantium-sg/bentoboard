import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, commitPaths, type GitRepo } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-uncommitted-secret-789'

const FIRST = 'bentoboard/projects/demo/to-do/DEMO-001-one.md'
const SECOND = 'bentoboard/projects/demo/to-do/DEMO-002-two.md'

const FIRST_CONTENT = '---\norder: 1\n---\n\n# DEMO-001 One\n\n## Tasks\n\n- [ ] Work\n'
const SECOND_CONTENT = '---\norder: 2\n---\n\n# DEMO-002 Two\n\n## Tasks\n\n- [ ] Work\n'
/** The edit of the working copy — it was never committed. */
const EDITED = `${SECOND_CONTENT}\nAn edit of the working copy.\n`

let root: string
let repoDir: string
let repo: GitRepo
let savedStateDir: string | undefined
let orderRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/order/route')
let phaseRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/phase/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/** A request to the route of a ticket of the board. */
function postRequest(route: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/kanban/ticket/demo/${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-uncommitted-'))
  repoDir = path.join(root, 'repo')
  const remoteDir = path.join(root, 'remote.git')
  const seedDir = path.join(root, 'seed')
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'seed.md'), '# Seed\n')
  await git(['add', '--', '.'], seedDir)
  await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'], seedDir)
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)
  await cloneProject({ dir: repoDir, remoteUrl: `file://${remoteDir}`, branch: 'main', token: TOKEN })
  repo = { dir: repoDir, env: process.env }

  for (const [gitPath, content] of [
    [FIRST, FIRST_CONTENT],
    [SECOND, SECOND_CONTENT],
  ] as const) {
    const ticketPath = path.join(repoDir, gitPath)
    await mkdir(path.dirname(ticketPath), { recursive: true })
    await writeFile(ticketPath, content, 'utf8')
  }
  await commitPaths(repo, [FIRST, SECOND], 'chore: seed tickets')

  orderRoute = await import('../app/api/kanban/ticket/[project]/[id]/order/route')
  phaseRoute = await import('../app/api/kanban/ticket/[project]/[id]/phase/route')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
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

  // The working copy stands at the content of HEAD before every test.
  await writeFile(path.join(repoDir, FIRST), FIRST_CONTENT, 'utf8')
  await writeFile(path.join(repoDir, SECOND), SECOND_CONTENT, 'utf8')
})

describe('the drag of a card with uncommitted work', () => {
  it('is refused by the order route and the file keeps its content', async () => {
    await writeFile(path.join(repoDir, SECOND), EDITED, 'utf8')

    const response = await orderRoute.POST(
      postRequest('DEMO-002/order', { index: 0 }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-002' }) }
    )

    expect(response.status).toBe(409)
    expect(await readFile(path.join(repoDir, SECOND), 'utf8')).toBe(EDITED)
  })

  it('is refused by the phase route and the card keeps its lane', async () => {
    await writeFile(path.join(repoDir, FIRST), EDITED, 'utf8')

    const response = await phaseRoute.POST(
      postRequest('DEMO-001/phase', { phase: 'in-progress' }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(409)
    expect(await readFile(path.join(repoDir, FIRST), 'utf8')).toBe(EDITED)
    await expect(readFile(path.join(repoDir, 'bentoboard/projects/demo/in-progress/DEMO-001-one.md'), 'utf8')).rejects.toThrow()
  })
})
