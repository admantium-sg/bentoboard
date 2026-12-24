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
import { parseTicketMarkdown } from '../lib/parsers/ticketParser'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-phase-note-secret-456'

const TICKET = 'bentoboard/projects/demo/to-do/DEMO-001-one.md'
const CONTENT = [
  '---',
  'order: 1',
  '---',
  '',
  '# DEMO-001 One',
  '',
  '## Tasks',
  '',
  '- [ ] Work',
  '',
  '## Phase History',
  '',
  '| Phase | Date | Notes |',
  '|-------|------|-------|',
  '',
].join('\n')

let root: string
let repoDir: string
/** The commit that holds the ticket in `to-do` — every test starts there. */
let seedCommit: string
let repo: GitRepo
let savedStateDir: string | undefined
let phaseRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/phase/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/** A request to the phase route of a ticket. */
function postRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/kanban/ticket/demo/DEMO-001/phase', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

/** The rows of the phase history of the ticket that sits in the given phase. */
async function phaseRows(phase: string): Promise<string[]> {
  const file = path.join(repoDir, 'bentoboard/projects/demo', phase, 'DEMO-001-one.md')
  const content = await readFile(file, 'utf8')
  return content.split('\n').filter((line) => line.startsWith('| ') && !line.startsWith('| Phase') && !line.startsWith('|---'))
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-phase-note-'))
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

  const ticketPath = path.join(repoDir, TICKET)
  await mkdir(path.dirname(ticketPath), { recursive: true })
  await writeFile(ticketPath, CONTENT, 'utf8')
  await commitPaths(repo, [TICKET], 'chore: seed ticket')
  seedCommit = (await git(['rev-parse', 'HEAD'], repoDir)).trim()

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

  // The ticket stands in `to-do` before every test.
  await git(['reset', '--hard', seedCommit], repoDir)
  await git(['clean', '-fd'], repoDir)
  const ticketPath = path.join(repoDir, TICKET)
  await mkdir(path.dirname(ticketPath), { recursive: true })
  await writeFile(ticketPath, CONTENT, 'utf8')
  await commitPaths(repo, [TICKET], 'chore: reset ticket')
})

describe('the row of a phase move', () => {
  it('carries a note that names the phase the ticket came from', async () => {
    const response = await phaseRoute.POST(
      postRequest({ phase: 'in-progress' }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(200)
    const rows = await phaseRows('in-progress')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toContain('| in-progress |')
    expect(rows[0]).toContain('moved from to-do to in-progress')
  })

  it('keeps the note of the request when the move brings one', async () => {
    const response = await phaseRoute.POST(
      postRequest({ phase: 'in-progress', notes: 'the reason of the operator' }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(200)
    const rows = await phaseRows('in-progress')
    expect(rows[0]).toContain('the reason of the operator')
    expect(rows[0]).not.toContain('moved from')
  })

  it('escapes a note that carries a pipe and a line break', async () => {
    const response = await phaseRoute.POST(
      postRequest({ phase: 'in-progress', notes: 'first | second\nthird' }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(200)
    const rows = await phaseRows('in-progress')
    expect(rows[0]).toContain('first \\| second third')
    // The table stays a table: the row has three cells, the phase and the date in front.
    expect(rows[0].split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim())).toHaveLength(3)
  })

  it('reads the note of a row back whole, even when it carries a pipe', async () => {
    await phaseRoute.POST(postRequest({ phase: 'in-progress', notes: 'first | second' }), {
      params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }),
    })

    const file = path.join(repoDir, 'bentoboard/projects/demo/in-progress/DEMO-001-one.md')
    const ticket = parseTicketMarkdown(await readFile(file, 'utf8'), file).ticket
    expect(ticket?.phaseHistory[0]?.notes).toBe('first | second')
  })

  it('writes a note on every move, so a return carries one', async () => {
    await phaseRoute.POST(postRequest({ phase: 'in-progress' }), {
      params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }),
    })
    await phaseRoute.POST(postRequest({ phase: 'in-review' }), {
      params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }),
    })
    await phaseRoute.POST(postRequest({ phase: 'to-do' }), {
      params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }),
    })

    const rows = await phaseRows('to-do')
    // The row of the return to `to-do` names the phase the ticket came from.
    const returnRow = rows.find((row) => row.includes('moved from in-review to to-do'))
    expect(returnRow).toBeDefined()
  })
})
