import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, makeGitEnv, runGit, type GitRepo } from '../lib/git/repo'
import { PHASES } from '../lib/phases'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-newproject-secret-token-987'

let root: string
let activeRepoDir: string
let counter = 0
let savedStateDir: string | undefined

let projectsRoute: typeof import('../app/api/kanban/projects/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function cloneFixture(): Promise<{ repo: GitRepo; repoDir: string }> {
  const name = `project-${counter++}`
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  const repoDir = path.join(root, `${name}-clone`)

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'seed.md'), '# Seed\n')
  await git(['add', '--', 'seed.md'], seedDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'],
    seedDir
  )
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)

  await cloneProject({
    dir: repoDir,
    remoteUrl: `file://${remoteDir}`,
    branch: 'main',
    token: TOKEN,
  })

  return { repo: { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }, repoDir }
}

function postRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/kanban/projects', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

function getRequest(): NextRequest {
  return new NextRequest('http://localhost/api/kanban/projects', {
    headers: { cookie: 'bb_session=token' },
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-new-project-'))
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  projectsRoute = await import('../app/api/kanban/projects/route')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.restoreAllMocks()
  vi.mocked(loadConfig).mockReturnValue({
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    stateDir: path.join(root, 'state'),
    pushIntervalMs: 300000,
  } satisfies GitHubConfig)
  setWorkspaceLookup({
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: activeRepoDir, githubToken: 'gh-token' })),
  })
})

describe('creating a project', () => {
  it('scaffolds the phase folders and commits them', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    const response = await projectsRoute.POST(postRequest({ slug: 'new-board' }))

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.success).toBe(true)
    expect(body.project.slug).toBe('new-board')
    expect(body.project.name).toBe('New Board')

    // every phase folder exists with a .gitkeep
    for (const phase of PHASES) {
      const keep = path.join(repoDir, 'projects', 'new-board', phase, '.gitkeep')
      expect(existsSync(keep)).toBe(true)
    }
    const listed = await runGit(repo, ['ls-tree', '-r', '--name-only', 'HEAD'])
    for (const phase of PHASES) {
      expect(listed).toContain(`projects/new-board/${phase}/.gitkeep`)
    }

    // the folders are committed
    const message = await runGit(repo, ['log', '-1', '--format=%s'])
    expect(message.trim()).toBe('feat(kanban): create project new-board')
  })

  it('lists the new project', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    await projectsRoute.POST(postRequest({ slug: 'listed-board' }))

    const response = await projectsRoute.GET(getRequest())
    expect(response.status).toBe(200)
    const body = await response.json()
    const slugs = body.projects.map((project: { slug: string }) => project.slug)
    expect(slugs).toContain('listed-board')
  })

  it('refuses a name that already exists', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    await projectsRoute.POST(postRequest({ slug: 'twice' }))
    const response = await projectsRoute.POST(postRequest({ slug: 'twice' }))

    expect(response.status).toBe(409)
    expect((await response.json()).error).toContain('already exists')
  })

  it('refuses an unsafe name', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    const response = await projectsRoute.POST(postRequest({ slug: '../escape' }))

    expect(response.status).toBe(400)
  })

  it('refuses a name with a path separator', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    const response = await projectsRoute.POST(postRequest({ slug: 'a/b' }))

    expect(response.status).toBe(400)
  })
})
