import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, commitPaths, makeGitEnv, runGit, type GitRepo } from '../lib/git/repo'
import { useBentoStore } from '../lib/store'
import type { KanbanTicket } from '../lib/types'
import { setWorkspaceLookup } from '../lib/workspace-request'
import { orderInContent } from '../lib/kanban-order'
import { parseTicketMarkdown } from '../lib/parsers/ticketParser'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-task9-secret-token-321'
const SEED = '# Seed\n'

let root: string
let activeRepoDir: string
let counter = 0
let savedStateDir: string | undefined

let ticketsRoute: typeof import('../app/api/kanban/tickets/route')
let ticketRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/route')
let contentRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/content/route')
let phaseRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/phase/route')
let statsRoute: typeof import('../app/api/kanban/stats/route')
let deleteRoute: typeof import('../app/api/fs/delete/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function cloneFixture(): Promise<{ repo: GitRepo; repoDir: string }> {
  const name = `scope-${counter++}`
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  const repoDir = path.join(root, `${name}-clone`)

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'seed.md'), SEED)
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

async function pathsIn(commit: string, repo: GitRepo): Promise<string[]> {
  const output = await runGit(repo, ['show', '--name-only', '--format=', commit])
  return output.trim().split('\n').filter((line) => line !== '').sort()
}

async function commitCount(repo: GitRepo): Promise<number> {
  const output = await runGit(repo, ['rev-list', '--count', 'HEAD'])
  return Number(output.trim())
}

async function seedTicket(
  repoDir: string,
  project: string,
  phase: string,
  filename: string,
  content: string
): Promise<string> {
  const dir = path.join(repoDir, 'bentoboard', 'projects', project, phase)
  await mkdir(dir, { recursive: true })
  const relative = `bentoboard/projects/${project}/${phase}/${filename}`
  await writeFile(path.join(repoDir, relative), content, 'utf8')
  return relative
}

function getRequest(url: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: { cookie: 'bb_session=token' },
  })
}

function bodyRequest(url: string, method: 'POST' | 'DELETE', body: unknown): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

function makeTicket(project: string, id: string): KanbanTicket {
  return {
    id,
    project,
    acronym: 'DEM',
    number: 1,
    title: `${project} ticket`,
    description: '',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    metadata: {},
    phase: 'backlog',
    phaseHistory: [],
    attempts: [],
    filePath: `/tmp/${project}/${id}.md`,
    modifiedAt: '2026-11-28T00:00:00Z',
  }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-ticket-scope-'))
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  ticketsRoute = await import('../app/api/kanban/tickets/route')
  ticketRoute = await import('../app/api/kanban/ticket/[project]/[id]/route')
  contentRoute = await import('../app/api/kanban/ticket/[project]/[id]/content/route')
  phaseRoute = await import('../app/api/kanban/ticket/[project]/[id]/phase/route')
  statsRoute = await import('../app/api/kanban/stats/route')
  deleteRoute = await import('../app/api/fs/delete/route')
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

describe('project-scoped tickets', () => {
  it('reads the ticket from the requested project', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir
    const oldPath = await seedTicket(repoDir, 'demo-a', 'backlog', 'DEMO-001-one.md', '# DEMO-001 From A\n')
    const newPath = await seedTicket(repoDir, 'demo-b', 'backlog', 'DEMO-001-one.md', '# DEMO-001 From B\n')
    await commitPaths(repo, [oldPath, newPath], 'chore: seed tickets')

    const response = await ticketRoute.GET(
      getRequest('/api/kanban/ticket/demo-b/DEMO-001'),
      { params: Promise.resolve({ project: 'demo-b', id: 'DEMO-001' }) }
    )
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.id).toBe('DEMO-001')
    expect(body.ticket.project).toBe('demo-b')
    expect(body.ticket.title).toBe('DEMO-001 From B')
    expect(body.ticket.filePath).toContain(path.join('demo-b', 'backlog'))

    const contentResponse = await contentRoute.GET(
      getRequest('/api/kanban/ticket/demo-b/DEMO-001/content'),
      { params: Promise.resolve({ project: 'demo-b', id: 'DEMO-001' }) }
    )
    expect(contentResponse.status).toBe(200)
    expect((await contentResponse.json()).content).toBe('# DEMO-001 From B\n')
  })

  it('commits a content update and keeps the stale-hash conflict', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir
    const ticketPath = await seedTicket(
      repoDir,
      'demo-b',
      'backlog',
      'DEMO-001-one.md',
      '# DEMO-001 One\n\n## Tasks\n- [ ] Work\n'
    )
    await commitPaths(repo, [ticketPath], 'chore: seed ticket')
    const params = { params: Promise.resolve({ project: 'demo-b', id: 'DEMO-001' }) }
    const before = await contentRoute.GET(getRequest('/api/kanban/ticket/demo-b/DEMO-001/content'), params)
    const { hash } = await before.json()

    const stale = await contentRoute.POST(bodyRequest('/api/kanban/ticket/demo-b/DEMO-001/content', 'POST', {
      content: '# Stale\n',
      expectedHash: 'deadbeef',
    }), params)
    expect(stale.status).toBe(409)

    const updated = await contentRoute.POST(bodyRequest('/api/kanban/ticket/demo-b/DEMO-001/content', 'POST', {
      content: '# Updated\n',
      expectedHash: hash,
    }), params)
    expect(updated.status).toBe(200)
    expect(await readFile(path.join(repoDir, ticketPath), 'utf8')).toBe('# Updated\n')
    expect(await commitCount(repo)).toBe(3)
    expect(await pathsIn('HEAD', repo)).toEqual([ticketPath])
  })

  it('moves a ticket in one commit with no copy left behind', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir
    const oldPath = await seedTicket(
      repoDir,
      'demo-b',
      'backlog',
      'DEMO-001-one.md',
      '# DEMO-001 One\n\n## Tasks\n- [ ] Work\n'
    )
    await commitPaths(repo, [oldPath], 'chore: seed ticket')

    const response = await phaseRoute.POST(
      bodyRequest('/api/kanban/ticket/demo-b/DEMO-001/phase', 'POST', { phase: 'done', notes: 'Task 9' }),
      { params: Promise.resolve({ project: 'demo-b', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      success: true,
      fromPhase: 'backlog',
      toPhase: 'done',
    })
    const newPath = path.join(repoDir, 'bentoboard', 'projects', 'demo-b', 'done', 'DEMO-001-one.md')
    expect(fs.existsSync(path.join(repoDir, oldPath))).toBe(false)
    expect(await readFile(newPath, 'utf8')).toContain('| done |')
    expect(await readFile(newPath, 'utf8')).toContain('Task 9')
    expect(await commitCount(repo)).toBe(3)
    expect(await pathsIn('HEAD', repo)).toEqual([
      'bentoboard/projects/demo-b/backlog/DEMO-001-one.md',
      'bentoboard/projects/demo-b/done/DEMO-001-one.md',
    ])
    expect(await runGit(repo, ['ls-tree', '-r', '--name-only', 'HEAD', '--', 'bentoboard/projects/demo-b/backlog'])).toBe('')
  })

  it('returns 409 when the generated ticket filename already exists', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir
    const seeded = await seedTicket(repoDir, 'demo-b', 'backlog', 'DEMO-001-one.md', '# Existing\n')
    await commitPaths(repo, [seeded], 'chore: seed duplicate')
    // A ticket that another tool wrote but did not commit yet.
    const target = await seedTicket(repoDir, 'demo-b', 'backlog', 'DEMO-002-one.md', '# Draft\n')

    const response = await ticketsRoute.POST(bodyRequest('/api/kanban/tickets', 'POST', {
      project: 'demo-b',
      title: 'One',
    }))

    expect(response.status).toBe(409)
    expect(await readFile(path.join(repoDir, target), 'utf8')).toBe('# Draft\n')
    expect(await commitCount(repo)).toBe(2)
  })

  it('creates a ticket whose frontmatter the parser reads', async () => {
    const { repoDir } = await cloneFixture()
    activeRepoDir = repoDir

    const response = await ticketsRoute.POST(bodyRequest('/api/kanban/tickets', 'POST', {
      project: 'demo-b',
      title: 'One',
    }))

    expect(response.status).toBe(200)
    const body = await response.json()
    const content = await readFile(path.join(repoDir, body.ticket.path), 'utf8')
    expect(content).toMatch(/^---\norder: 1\npriority: medium\ntype: feature\n---/)
    expect(content).not.toMatch(/^- (?:Order|Priority|Type):/m)

    const parsed = parseTicketMarkdown(content, body.ticket.path, { phase: 'backlog', project: 'demo-b' })
    expect(parsed.ticket?.metadata).toMatchObject({ order: '1', priority: 'medium', type: 'feature' })
    expect(parsed.ticket?.priority).toBe('medium')
    expect(orderInContent(content)).toBe(1)
  })

  it('counts only ticket tasks in project stats', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir
    const ticketPath = await seedTicket(repoDir, 'demo-b', 'backlog', 'DEMO-001-one.md', [
      '---',
      'priority: high',
      '---',
      '',
      '# DEMO-001 One',
      '',
      '## Tasks',
      '- [x] Write tests',
      '- [ ] Review code',
      '',
      '## Acceptance Criteria',
      '- [x] Accepted',
      '- [ ] Pending',
      '',
      '## Questions & Assumption Check',
      '- [ ] Open question',
      '- [x] Assumption',
      '',
    ].join('\n'))
    await commitPaths(repo, [ticketPath], 'chore: seed stats ticket')

    const response = await statsRoute.GET(getRequest('/api/kanban/stats?project=demo-b'))

    expect(response.status).toBe(200)
    expect((await response.json()).stats).toMatchObject({
      total: 1,
      completedTasks: 1,
      totalTasks: 2,
      averageTaskCompletion: 50,
      byPriority: { high: 1 },
    })
  })

  it('deletes a symlink without deleting its target', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir
    const targetDir = path.join(repoDir, 'real-dir')
    await mkdir(targetDir, { recursive: true })
    await writeFile(path.join(targetDir, 'kept.md'), 'keep\n', 'utf8')
    await symlink('real-dir', path.join(repoDir, 'link'), 'dir')
    await commitPaths(repo, ['real-dir/kept.md', 'link'], 'chore: seed symlink')

    const response = await deleteRoute.DELETE(bodyRequest('/api/fs/delete', 'DELETE', { path: 'link' }))

    expect(response.status).toBe(200)
    expect(fs.existsSync(path.join(repoDir, 'link'))).toBe(false)
    expect(fs.lstatSync(targetDir).isDirectory()).toBe(true)
    expect(await readFile(path.join(targetDir, 'kept.md'), 'utf8')).toBe('keep\n')
    expect(await commitCount(repo)).toBe(3)
    expect(await pathsIn('HEAD', repo)).toEqual(['link'])
  })

  it('deletes a symlink to the workspace root without removing the root', async () => {
    const { repo, repoDir } = await cloneFixture()
    activeRepoDir = repoDir
    await writeFile(path.join(repoDir, 'root-keep.md'), 'keep root\n', 'utf8')
    await commitPaths(repo, ['root-keep.md'], 'chore: seed root file')
    const linkPath = path.join(repoDir, 'root-link')
    await symlink('.', linkPath, 'dir')

    const response = await deleteRoute.DELETE(bodyRequest('/api/fs/delete', 'DELETE', { path: 'root-link' }))

    expect(response.status).toBe(200)
    expect(fs.existsSync(linkPath)).toBe(false)
    expect(fs.lstatSync(repoDir).isDirectory()).toBe(true)
    expect(await readFile(path.join(repoDir, 'root-keep.md'), 'utf8')).toBe('keep root\n')
  })

  it('keys client tickets by project and id', () => {
    useBentoStore.setState({ tickets: {} })
    const fromA = makeTicket('demo-a', 'DEMO-001')
    const fromB = makeTicket('demo-b', 'DEMO-001')

    useBentoStore.getState().upsertTicket(fromA)
    useBentoStore.getState().upsertTicket(fromB)

    expect(Object.keys(useBentoStore.getState().tickets).sort()).toEqual([
      'demo-a/DEMO-001',
      'demo-b/DEMO-001',
    ])

    useBentoStore.getState().setTickets({ 'demo-a/DEMO-001': fromA })

    expect(useBentoStore.getState().tickets['demo-a/DEMO-001']).toEqual(fromA)
    expect(useBentoStore.getState().tickets['demo-b/DEMO-001']).toBeUndefined()
  })
})
