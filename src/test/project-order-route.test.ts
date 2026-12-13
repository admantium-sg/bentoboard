import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, makeGitEnv, runGit, type GitRepo } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-projectorder-secret-token-987'

let root: string
let activeRepoDir: string
let counter = 0
let savedStateDir: string | undefined

let projectsRoute: typeof import('../app/api/kanban/projects/route')
let orderRoute: typeof import('../app/api/kanban/project/[slug]/order/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function cloneFixture(): Promise<{ repo: GitRepo; repoDir: string }> {
  const name = `order-${counter++}`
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

function getRequest(): NextRequest {
  return new NextRequest('http://localhost/api/kanban/projects', {
    headers: { cookie: 'bb_session=token' },
  })
}

function postOrderRequest(slug: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/kanban/project/${slug}/order`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

/** The order of every project of the list, in the order of the list. */
async function listedOrder(repoDir: string): Promise<string[]> {
  const response = await projectsRoute.GET(getRequest())
  const body = await response.json()
  return body.projects.map((project: { slug: string }) => project.slug)
}

/** The order out of the frontmatter of a project. */
function orderOf(repoDir: string, slug: string): string | null {
  const file = path.join(repoDir, 'bentoboard', 'projects', slug, 'project.md')
  if (!existsSync(file)) return null
  const content = readFileSync(file, 'utf-8')
  const match = content.match(/^order:\s*(.+)$/m)
  return match === null ? null : (match[1] ?? '').trim()
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-project-order-'))
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  projectsRoute = await import('../app/api/kanban/projects/route')
  orderRoute = await import('../app/api/kanban/project/[slug]/order/route')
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

describe('the order of the projects', () => {
  it('puts a new project at the end of the list', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    await projectsRoute.POST(
      new NextRequest('http://localhost/api/kanban/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
        body: JSON.stringify({ slug: 'alpha' }),
      })
    )
    await projectsRoute.POST(
      new NextRequest('http://localhost/api/kanban/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
        body: JSON.stringify({ slug: 'bravo' }),
      })
    )

    // the new project carries an order
    expect(orderOf(repoDir, 'bravo')).toBe('0')
    // the list is in the alphabetical order, the projects without an order
    expect(await listedOrder(repoDir)).toEqual(['alpha', 'bravo'])
  })

  it('writes the order of a moved project into its project file', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    for (const slug of ['alpha', 'bravo', 'charlie']) {
      await projectsRoute.POST(
        new NextRequest('http://localhost/api/kanban/projects', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
          body: JSON.stringify({ slug }),
        })
      )
    }

    // charlie to the top of the list
    const response = await orderRoute.POST(postOrderRequest('charlie', { index: 0 }), {
      params: Promise.resolve({ slug: 'charlie' }),
    })

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.success).toBe(true)

    // the order is in the frontmatter of the project
    expect(orderOf(repoDir, 'charlie')).not.toBe(null)
    // the list has the new order
    expect(await listedOrder(repoDir)).toEqual(['charlie', 'alpha', 'bravo'])

    // one file, one commit
    const changed = await runGit(repo, ['show', '--name-only', '--format=', 'HEAD'])
    expect(changed.trim().split('\n').filter((line) => line !== '')).toEqual([
      'bentoboard/projects/charlie/project.md',
    ])
    const message = await runGit(repo, ['log', '-1', '--format=%s'])
    expect(message.trim()).toBe('feat(kanban): reorder projects charlie')
  })

  it('keeps the order of the other projects', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    for (const slug of ['alpha', 'bravo']) {
      await projectsRoute.POST(
        new NextRequest('http://localhost/api/kanban/projects', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
          body: JSON.stringify({ slug }),
        })
      )
    }
    const before = orderOf(repoDir, 'alpha')

    await orderRoute.POST(postOrderRequest('bravo', { index: 0 }), {
      params: Promise.resolve({ slug: 'bravo' }),
    })

    expect(orderOf(repoDir, 'alpha')).toBe(before)
    expect(await listedOrder(repoDir)).toEqual(['bravo', 'alpha'])
  })

  it('refuses an unknown project', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    const response = await orderRoute.POST(postOrderRequest('ghost', { index: 0 }), {
      params: Promise.resolve({ slug: 'ghost' }),
    })

    expect(response.status).toBe(404)
  })

  it('refuses an unsafe slug', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    const response = await orderRoute.POST(postOrderRequest('../escape', { index: 0 }), {
      params: Promise.resolve({ slug: '../escape' }),
    })

    expect(response.status).toBe(400)
  })

  it('refuses a body without an index', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    const response = await orderRoute.POST(postOrderRequest('alpha', {}), {
      params: Promise.resolve({ slug: 'alpha' }),
    })

    expect(response.status).toBe(400)
  })
})
