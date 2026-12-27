import { execFile } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-horizons-secret-token-4711'

let root: string
let activeRepoDir: string
let counter = 0
let savedStateDir: string | undefined

let horizonsRoute: typeof import('../app/api/kanban/horizons/route')

const REGISTRY = `---
horizons:
  - week
  - month
---

# Horizons
`

const TICKET = `---
order: 1
priority: medium
type: feature
horizon: week
---

# DEMO-001 The first ticket

## Description

The body of the ticket.
`

const TICKET_OF_THE_OTHER_HORIZON = `---
order: 2
priority: medium
type: feature
horizon: month
---

# DEMO-002 The second ticket
`

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/**
 * A workspace with a registry of two horizons and one ticket in the first one.
 */
async function cloneFixture(): Promise<string> {
  const name = `horizons-${counter++}`
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  const repoDir = path.join(root, `${name}-clone`)

  await mkdir(path.join(seedDir, 'bentoboard', 'projects', 'demo', 'to-do'), { recursive: true })
  await mkdir(path.join(seedDir, 'bentoboard', 'projects', 'demo', 'backlog'), { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'bentoboard', 'horizons.md'), REGISTRY)
  await writeFile(path.join(seedDir, 'bentoboard', 'projects', 'demo', 'project.md'), '---\nname: Demo\n---\n')
  await writeFile(path.join(seedDir, 'bentoboard', 'projects', 'demo', 'to-do', 'DEMO-001-first-ticket.md'), TICKET)
  await writeFile(
    path.join(seedDir, 'bentoboard', 'projects', 'demo', 'backlog', 'DEMO-002-second-ticket.md'),
    TICKET_OF_THE_OTHER_HORIZON
  )
  await git(['add', '--', 'bentoboard'], seedDir)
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
  // The app checks the repository out, so the working copy holds the files.
  await git(['checkout', 'HEAD', '--', '.'], repoDir)

  return repoDir
}

function getRequest(): NextRequest {
  return new NextRequest('http://localhost/api/kanban/horizons', {
    headers: { cookie: 'bb_session=token' },
  })
}

function postRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/kanban/horizons', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

/** The names of the registry, in their order. */
function registryOf(repoDir: string): string[] {
  const content = readFileSync(path.join(repoDir, 'bentoboard', 'horizons.md'), 'utf-8')
  const match = content.match(/^horizons:\n((?:\s+- .*\n)+)/m)
  if (match === null) return []
  return match[1]
    .split('\n')
    .map((line) => line.replace(/^\s+-\s*/, '').trim())
    .filter((name) => name !== '')
}

/** The horizon of a ticket, read from the key of its frontmatter. */
function horizonOfTicket(repoDir: string, file = 'to-do/DEMO-001-first-ticket.md'): string | null {
  const content = readFileSync(path.join(repoDir, 'bentoboard', 'projects', 'demo', file), 'utf-8')
  const match = content.match(/^horizon:\s*(.+)$/m)
  return match === null ? null : (match[1] ?? '').trim()
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-horizons-'))
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  horizonsRoute = await import('../app/api/kanban/horizons/route')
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

describe('the horizons of the workspace', () => {
  it('lists the horizons with their members', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.GET(getRequest())
    const body = await response.json()

    expect(body.horizons.map((horizon: { name: string }) => horizon.name)).toEqual(['week', 'month'])
    const week = body.horizons.find((horizon: { name: string }) => horizon.name === 'week')
    expect(week.tickets.map((ticket: { id: string }) => ticket.id)).toEqual(['DEMO-001'])
    const month = body.horizons.find((horizon: { name: string }) => horizon.name === 'month')
    expect(month.tickets.map((ticket: { id: string }) => ticket.id)).toEqual(['DEMO-002'])
  })

  it('creates a horizon with a name', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.POST(postRequest({ action: 'create', name: 'future' }))

    expect(response.status).toBe(200)
    expect(registryOf(activeRepoDir)).toEqual(['week', 'month', 'future'])
  })

  it('refuses a horizon that exists already', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.POST(postRequest({ action: 'create', name: 'week' }))

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'The horizon already exists' })
  })

  it('refuses a name that is not a plain name', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.POST(postRequest({ action: 'create', name: '../evil' }))

    expect(response.status).toBe(400)
  })

  it('renames a horizon and its members', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.POST(postRequest({ action: 'rename', name: 'week', newName: 'sprint' }))

    expect(response.status).toBe(200)
    expect(registryOf(activeRepoDir)).toEqual(['sprint', 'month'])
    expect(horizonOfTicket(activeRepoDir)).toBe('sprint')
    // the ticket of the other horizon keeps its horizon
    expect(horizonOfTicket(activeRepoDir, 'backlog/DEMO-002-second-ticket.md')).toBe('month')
  })

  it('reports a horizon that does not exist', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.POST(postRequest({ action: 'rename', name: 'nope', newName: 'sprint' }))

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Horizon not found' })
  })

  it('removes a horizon and keeps its tickets', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.POST(postRequest({ action: 'remove', name: 'week' }))

    expect(response.status).toBe(200)
    expect(registryOf(activeRepoDir)).toEqual(['month'])
    expect(horizonOfTicket(activeRepoDir)).toBeNull()
    expect(
      existsSync(path.join(activeRepoDir, 'bentoboard', 'projects', 'demo', 'to-do', 'DEMO-001-first-ticket.md'))
    ).toBe(true)
  })

  it('moves a horizon to another place of the order', async () => {
    activeRepoDir = await cloneFixture()

    const response = await horizonsRoute.POST(postRequest({ action: 'reorder', name: 'month', index: 0 }))

    expect(response.status).toBe(200)
    expect(registryOf(activeRepoDir)).toEqual(['month', 'week'])
  })

  it('keeps a change of the user that is not committed yet', async () => {
    activeRepoDir = await cloneFixture()

    // The user changed the registry in the working copy and did not commit it.
    const registryPath = path.join(activeRepoDir, 'bentoboard', 'horizons.md')
    const changed = readFileSync(registryPath, 'utf-8').replace('# Horizons', '# Horizons of the workspace')
    writeFileSync(registryPath, changed)

    await horizonsRoute.POST(postRequest({ action: 'create', name: 'future' }))

    expect(readFileSync(registryPath, 'utf-8')).toContain('# Horizons of the workspace')
  })

  it('refuses to write a registry that cannot be read', async () => {
    activeRepoDir = await cloneFixture()

    // The frontmatter of the registry is broken: a write would throw the
    // names of the user away.
    const registryPath = path.join(activeRepoDir, 'bentoboard', 'horizons.md')
    const broken = readFileSync(registryPath, 'utf-8').replace('horizons:', 'horizons: [')
    writeFileSync(registryPath, broken)

    const response = await horizonsRoute.POST(postRequest({ action: 'create', name: 'future' }))

    expect(response.status).toBe(409)
    expect(readFileSync(registryPath, 'utf-8')).toBe(broken)
  })

  it('keeps the registry and the members when a member cannot be written', async () => {
    activeRepoDir = await cloneFixture()

    // A second member of the horizon, in the folder that is written first.
    const backlog = path.join(activeRepoDir, 'bentoboard', 'projects', 'demo', 'backlog')
    writeFileSync(
      path.join(backlog, 'DEMO-003-third-ticket.md'),
      `---
order: 3\npriority: medium\ntype: feature\nhorizon: week\n---\n\n# DEMO-003 The third ticket\n`,
      'utf-8'
    )
    await git(['add', '--', 'bentoboard'], activeRepoDir)
    await git(
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: third ticket'],
      activeRepoDir
    )

    // The folder of the other member cannot be written.
    const toDo = path.join(activeRepoDir, 'bentoboard', 'projects', 'demo', 'to-do')
    const registryPath = path.join(activeRepoDir, 'bentoboard', 'horizons.md')
    const registryBefore = readFileSync(registryPath, 'utf-8')
    chmodSync(toDo, 0o555)
    try {
      const response = await horizonsRoute.POST(postRequest({ action: 'rename', name: 'week', newName: 'sprint' }))
      expect(response.status).toBe(500)
    } finally {
      chmodSync(toDo, 0o755)
    }

    // The registry keeps its old names and every member keeps its key.
    expect(readFileSync(registryPath, 'utf-8')).toBe(registryBefore)
    expect(registryOf(activeRepoDir)).toEqual(['week', 'month'])
    expect(horizonOfTicket(activeRepoDir, 'backlog/DEMO-003-third-ticket.md')).toBe('week')
    expect(horizonOfTicket(activeRepoDir)).toBe('week')
  })

  it('keeps the members when the registry cannot be written', async () => {
    activeRepoDir = await cloneFixture()

    // The folder of the registry cannot be written: the write of the file
    // fails, the folder of the members stays writable.
    const bentoboard = path.join(activeRepoDir, 'bentoboard')
    const registryPath = path.join(bentoboard, 'horizons.md')
    const registryBefore = readFileSync(registryPath, 'utf-8')
    chmodSync(bentoboard, 0o555)
    try {
      const response = await horizonsRoute.POST(postRequest({ action: 'remove', name: 'week' }))
      expect(response.status).toBe(500)
    } finally {
      chmodSync(bentoboard, 0o755)
    }

    // The member keeps its old key and the registry keeps its names.
    expect(horizonOfTicket(activeRepoDir)).toBe('week')
    expect(readFileSync(registryPath, 'utf-8')).toBe(registryBefore)
    expect(registryOf(activeRepoDir)).toEqual(['week', 'month'])
  })

  it('reports a registry that cannot be read', async () => {
    activeRepoDir = await cloneFixture()

    const registryPath = path.join(activeRepoDir, 'bentoboard', 'horizons.md')
    writeFileSync(registryPath, readFileSync(registryPath, 'utf-8').replace('horizons:', 'horizons: ['))

    const response = await horizonsRoute.GET(getRequest())

    expect(response.status).toBe(409)
  })
})
