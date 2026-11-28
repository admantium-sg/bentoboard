import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))
vi.mock('../lib/git/repo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/git/repo')>()
  return {
    ...actual,
    runGit: vi.fn(async (repo: Parameters<typeof actual.runGit>[0], args: string[]) => {
      if (args.includes('status') && args.includes('-z') && !args.includes('--no-renames')) {
        return 'R  kanban/demo/done/DEMO-001-one.md\0kanban/demo/backlog/DEMO-001-one.md\0'
      }
      return actual.runGit(repo, args)
    }),
  }
})

import { loadConfig, type GitLabConfig } from '../lib/git/config'
import { cloneProject, commitPaths, runGit, type GitRepo } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-rename-status-secret-456'
const OLD_PATH = 'kanban/demo/backlog/DEMO-001-one.md'
const NEW_PATH = 'kanban/demo/done/DEMO-001-one.md'
const TICKET = '# DEMO-001 One\n\n## Tasks\n- [ ] Work\n'

let root: string
let repoDir: string
let repo: GitRepo
let savedStateDir: string | undefined
let phaseRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/phase/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-rename-status-'))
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

  const ticketPath = path.join(repoDir, OLD_PATH)
  await mkdir(path.dirname(ticketPath), { recursive: true })
  await writeFile(ticketPath, TICKET, 'utf8')
  await commitPaths(repo, [OLD_PATH], 'chore: seed ticket')

  phaseRoute = await import('../app/api/kanban/ticket/[project]/[id]/phase/route')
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

describe('route status parsing', () => {
  it('commits a phase move when git status reports a staged rename', async () => {
    const response = await phaseRoute.POST(
      new NextRequest('http://localhost/api/kanban/ticket/demo/DEMO-001/phase', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
        body: JSON.stringify({ phase: 'done' }),
      }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(200)
    const paths = (await runGit(repo, ['show', '--name-only', '--format=', 'HEAD']))
      .trim().split('\n').filter((line) => line !== '').sort()
    expect(paths).toEqual([NEW_PATH, OLD_PATH].sort())
    expect(await readdir(path.join(repoDir, 'kanban', 'demo', 'done'))).toEqual(['DEMO-001-one.md'])
  })
})
