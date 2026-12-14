import { execFile } from 'node:child_process'
import fs from 'fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { enqueueCommit } from '../lib/git/queue'

import {
  cloneProject,
  makeGitEnv,
  runGit,
  type GitRepo,
} from '../lib/git/repo'
import * as repoModule from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'
import { sha256 } from '../lib/security'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })


const execFileAsync = promisify(execFile)

function deferred<T = void>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

const TOKEN = 'glpat-task8-secret-token-654'
const SEED_NOTE = '# Seed\n'
const SEED_INBOX_NOTE = '# Seed Inbox\n'

let root: string
let activeRepoDir: string
let savedStateDir: string | undefined
let writeRoute: typeof import('../app/api/fs/write/route')
let createRoute: typeof import('../app/api/fs/create/route')
let mkdirRoute: typeof import('../app/api/fs/mkdir/route')
let deleteRoute: typeof import('../app/api/fs/delete/route')
let docsRoute: typeof import('../app/api/docs/[...path]/route')
let contentRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/content/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function cloneFixture(name: string): Promise<{ repo: GitRepo; repoDir: string }> {
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  const repoDir = path.join(root, `${name}-clone`)

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'note.md'), SEED_NOTE)
  await mkdir(path.join(seedDir, 'bentoboard/inbox'), { recursive: true })
  await writeFile(path.join(seedDir, 'bentoboard/inbox/note.md'), SEED_INBOX_NOTE)
  await git(['add', '--', '.'], seedDir)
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

async function materialize(repo: GitRepo): Promise<void> {
  await runGit(repo, ['checkout', 'HEAD', '--', '.'])
}

async function pathsIn(commit: string, repo: GitRepo): Promise<string[]> {
  const output = await runGit(repo, ['show', '--name-only', '--format=', commit])
  return output.trim().split('\n').filter((line) => line !== '')
}

function bodyRequest(url: string, method: 'POST' | 'DELETE', body: unknown): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

function docsRequest(docPath: string, body: unknown): NextRequest {
  return bodyRequest(`/api/docs/${docPath}`, 'POST', body)
}

function getRequest(url: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: { cookie: 'bb_session=token' },
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-commit-queue-'))
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  writeRoute = await import('../app/api/fs/write/route')
  createRoute = await import('../app/api/fs/create/route')
  mkdirRoute = await import('../app/api/fs/mkdir/route')
  deleteRoute = await import('../app/api/fs/delete/route')
  docsRoute = await import('../app/api/docs/[...path]/route')
  contentRoute = await import('../app/api/kanban/ticket/[project]/[id]/content/route')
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

describe('enqueueCommit', () => {
  it('serializes two disjoint commits in enqueue order', async () => {
    const { repo, repoDir } = await cloneFixture('queue-order')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'a.md'), 'a\n')
    await writeFile(path.join(repoDir, 'b.md'), 'b\n')

    const [first, second] = await Promise.all([
      enqueueCommit(repo, ['a.md'], 'docs: add a'),
      enqueueCommit(repo, ['b.md'], 'docs: add b'),
    ])

    expect(first).not.toBeNull()
    expect(second).not.toBeNull()
    expect((await runGit(repo, ['rev-parse', 'HEAD^'])).trim()).toBe(first)
    expect(await pathsIn('HEAD', repo)).toEqual(['b.md'])
    expect(await pathsIn('HEAD^', repo)).toEqual(['a.md'])
    expect((await runGit(repo, ['log', '-2', '--format=%s'])).trim().split('\n')).toEqual([
      'docs: add b',
      'docs: add a',
    ])
  })

  it('lets a later commit through after one fails', async () => {
    const { repo, repoDir } = await cloneFixture('queue-failure')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'bad.md'), 'bad\n')

    await expect(enqueueCommit(repo, ['bad.md'], '')).rejects.toBeInstanceOf(Error)

    const oid = await enqueueCommit(repo, ['bad.md'], 'docs: add bad')
    expect(oid).not.toBeNull()
    expect((await runGit(repo, ['rev-parse', 'HEAD'])).trim()).toBe(oid)
    expect(await pathsIn('HEAD', repo)).toEqual(['bad.md'])
  })

  it('returns null when no listed path changed', async () => {
    const { repo } = await cloneFixture('queue-noop')
    await materialize(repo)
    const before = (await runGit(repo, ['rev-parse', 'HEAD'])).trim()

    await expect(enqueueCommit(repo, ['note.md'], 'docs: no change')).resolves.toBeNull()
    expect((await runGit(repo, ['rev-parse', 'HEAD'])).trim()).toBe(before)
  })
})

describe('mutating routes in GitHub mode', () => {
  it('commits two writes as separate commits', async () => {
    const { repo, repoDir } = await cloneFixture('route-write')
    activeRepoDir = repoDir
    await materialize(repo)

    const first = await writeRoute.POST(bodyRequest('/api/fs/write', 'POST', {
      path: 'a.md',
      content: 'a\n',
      expectedHash: sha256(''),
    }))
    const second = await writeRoute.POST(bodyRequest('/api/fs/write', 'POST', {
      path: 'b.md',
      content: 'b\n',
      expectedHash: sha256(''),
    }))

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(await pathsIn('HEAD', repo)).toEqual(['b.md'])
    expect(await pathsIn('HEAD^', repo)).toEqual(['a.md'])
    expect((await runGit(repo, ['log', '-2', '--format=%s'])).trim().split('\n')).toEqual([
      'fs: write b.md',
      'fs: write a.md',
    ])
  })

  it('creates a doc without an expected hash and keeps conflict checks', async () => {
    const { repo, repoDir } = await cloneFixture('route-doc')
    activeRepoDir = repoDir
    await materialize(repo)

    const created = await docsRoute.POST(docsRequest('bentoboard/inbox/new.md', { content: '# New\n' }), {
      params: Promise.resolve({ path: ['bentoboard', 'inbox', 'new.md'] }),
    })
    const stale = await docsRoute.POST(docsRequest('bentoboard/inbox/new.md', {
      content: '# Stale\n',
      expectedHash: 'deadbeef',
    }), { params: Promise.resolve({ path: ['bentoboard', 'inbox', 'new.md'] }) })
    const missingHash = await docsRoute.POST(docsRequest('bentoboard/inbox/new.md', { content: '# Missing\n' }), {
      params: Promise.resolve({ path: ['bentoboard', 'inbox', 'new.md'] }),
    })

    expect(created.status).toBe(200)
    expect(stale.status).toBe(409)
    expect(missingHash.status).toBe(400)
    expect(await readFile(path.join(repoDir, 'bentoboard', 'inbox', 'new.md'), 'utf8')).toBe('# New\n')
    expect((await runGit(repo, ['rev-list', '--count', 'HEAD'])).trim()).toBe('2')
    expect(await pathsIn('HEAD', repo)).toEqual(['bentoboard/inbox/new.md'])
  })

  it('commits create, mkdir and delete paths separately', async () => {
    const { repo, repoDir } = await cloneFixture('route-lifecycle')
    activeRepoDir = repoDir
    await materialize(repo)

    const created = await createRoute.POST(bodyRequest('/api/fs/create', 'POST', {
      path: 'inbox/new.md',
      content: '# New\n',
    }))
    const dir = await mkdirRoute.POST(bodyRequest('/api/fs/mkdir', 'POST', { path: 'inbox/folder' }))
    const removed = await deleteRoute.DELETE(bodyRequest('/api/fs/delete', 'DELETE', { path: 'note.md' }))

    expect(created.status).toBe(200)
    expect(dir.status).toBe(200)
    expect(removed.status).toBe(200)
    expect(await pathsIn('HEAD', repo)).toEqual(['note.md'])
    expect(await pathsIn('HEAD^', repo)).toEqual(['inbox/folder/.gitkeep'])
    expect(await pathsIn('HEAD^^', repo)).toEqual(['inbox/new.md'])
  })

  it('does not let a second write erase the first write to the same path', async () => {
    const { repo, repoDir } = await cloneFixture('route-write-race')
    activeRepoDir = repoDir
    await materialize(repo)

    const firstWritten = deferred()
    let checkouts = 0
    let statusSeen = false
    const realRunGit = repoModule.runGit
    const gitSpy = vi.spyOn(repoModule, 'runGit').mockImplementation((gitRepo, args) => {
      if (args[0] === 'checkout' && args[3] === 'note.md') {
        checkouts += 1
        if (checkouts === 2) return firstWritten.promise.then(() => realRunGit(gitRepo, args))
      }
      if (args[0] === 'status' && !statusSeen) {
        statusSeen = true
        firstWritten.resolve()
      }
      return realRunGit(gitRepo, args)
    })

    let first: Response
    let second: Response
    try {
      [first, second] = await Promise.all([
        writeRoute.POST(bodyRequest('/api/fs/write', 'POST', {
          path: 'note.md',
          content: 'first\n',
          expectedHash: sha256(SEED_NOTE),
        })),
        writeRoute.POST(bodyRequest('/api/fs/write', 'POST', {
          path: 'note.md',
          content: 'second\n',
          expectedHash: sha256(SEED_NOTE),
        })),
      ])
    } finally {
      gitSpy.mockRestore()
    }

    expect(first.status).toBe(200)
    expect(second.status).toBe(409)
    expect(await readFile(path.join(repoDir, 'note.md'), 'utf8')).toBe('first\n')
    expect((await runGit(repo, ['rev-list', '--count', 'HEAD'])).trim()).toBe('2')
    expect(await pathsIn('HEAD', repo)).toEqual(['note.md'])
    expect(await runGit(repo, ['show', 'HEAD:note.md'])).toBe('first\n')
  })

  it('does not discard an external edit when a stale hash conflicts', async () => {
    const { repo, repoDir } = await cloneFixture('route-stale-external')
    activeRepoDir = repoDir
    await materialize(repo)
    await writeFile(path.join(repoDir, 'note.md'), '# External draft\n')

    const response = await writeRoute.POST(bodyRequest('/api/fs/write', 'POST', {
      path: 'note.md',
      content: '# New content\n',
      expectedHash: sha256(SEED_NOTE),
    }))

    expect(response.status).toBe(409)
    expect(await readFile(path.join(repoDir, 'note.md'), 'utf8')).toBe('# External draft\n')
  })

  it('keeps one winner when two ticket saves share a hash', async () => {
    const { repo, repoDir } = await cloneFixture('route-ticket-race')
    activeRepoDir = repoDir
    await materialize(repo)

    const ticketDir = path.join(repoDir, 'bentoboard', 'projects', 'demo', 'backlog')
    await mkdir(ticketDir, { recursive: true })
    const initial = '# DEMO-001 One\n'
    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), initial)
    await runGit(repo, ['add', '--', 'bentoboard/projects/demo/backlog/DEMO-001-one.md'])
    await runGit(repo, ['-c', 'user.name=Test', '-c', 'user.email=test@example', 'commit', '-m', 'chore: seed ticket'])
    const params = { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }

    const [first, second] = await Promise.all(['first\n', 'second\n'].map((content) =>
      contentRoute.POST(bodyRequest('/api/kanban/ticket/demo/DEMO-001/content', 'POST', {
        content,
        expectedHash: sha256(initial),
      }), params)
    ))

    expect([first.status, second.status].sort()).toEqual([200, 409])
  })

  it('refuses to overwrite a file another request already committed', async () => {
    const { repo, repoDir } = await cloneFixture('route-create-race')
    activeRepoDir = repoDir
    await materialize(repo)

    const winner = await createRoute.POST(bodyRequest('/api/fs/create', 'POST', {
      path: 'race.md',
      content: '# Winner\n',
    }))
    expect(winner.status).toBe(200)

    const target = path.join(repoDir, 'race.md')
    const loser = await createRoute.POST(bodyRequest('/api/fs/create', 'POST', {
      path: 'race.md',
      content: '# Loser\n',
    }))

    expect(loser.status).toBe(409)
    expect(await readFile(target, 'utf8')).toBe('# Winner\n')
    expect(await runGit(repo, ['show', 'HEAD:race.md'])).toBe('# Winner\n')
    expect((await runGit(repo, ['rev-list', '--count', 'HEAD'])).trim()).toBe('2')
  })

  it('commits through a workspace reached by a symlinked parent', async () => {
    const { repo, repoDir } = await cloneFixture('route-symlink')
    const linkedParent = path.join(root, 'linked')
    await symlink(root, linkedParent, 'dir')
    const linkedRepoDir = path.join(linkedParent, path.basename(repoDir))
    activeRepoDir = linkedRepoDir
    await runGit({ ...repo, dir: linkedRepoDir }, ['checkout', 'HEAD', '--', '.'])

    const response = await writeRoute.POST(bodyRequest('/api/fs/write', 'POST', {
      path: 'note.md',
      content: '# Linked\n',
      expectedHash: sha256(SEED_NOTE),
    }))

    expect(response.status).toBe(200)
    expect(await readFile(path.join(repoDir, 'note.md'), 'utf8')).toBe('# Linked\n')
    expect(await pathsIn('HEAD', repo)).toEqual(['note.md'])
    expect(await runGit(repo, ['show', 'HEAD:note.md'])).toBe('# Linked\n')
  })

  it('reads docs from the repository without resetting the working tree', async () => {
    const { repo, repoDir } = await cloneFixture('route-get')
    activeRepoDir = repoDir
    await materialize(repo)

    await writeFile(path.join(repoDir, 'bentoboard/inbox/note.md'), '# Local edit\n')
    const edited = await docsRoute.GET(getRequest('/api/docs/bentoboard/inbox/note.md'), {
      params: Promise.resolve({ path: ['bentoboard', 'inbox', 'note.md'] }),
    })
    const editedBody = await edited.json()

    expect(edited.status).toBe(200)
    expect(editedBody.content).toBe(SEED_INBOX_NOTE)
    expect(await readFile(path.join(repoDir, 'bentoboard/inbox/note.md'), 'utf8')).toBe('# Local edit\n')

    fs.rmSync(path.join(repoDir, 'bentoboard/inbox/note.md'))
    const committed = await docsRoute.GET(getRequest('/api/docs/bentoboard/inbox/note.md'), {
      params: Promise.resolve({ path: ['bentoboard', 'inbox', 'note.md'] }),
    })
    const committedBody = await committed.json()

    expect(committed.status).toBe(200)
    expect(committedBody.content).toBe(SEED_INBOX_NOTE)
    expect(fs.existsSync(path.join(repoDir, 'bentoboard/inbox/note.md'))).toBe(false)
  })

  it('refuses a file of the user as a document', async () => {
    const { repo, repoDir } = await cloneFixture('route-outside')
    activeRepoDir = repoDir
    await materialize(repo)

    const response = await docsRoute.GET(getRequest('/api/docs/note.md'), {
      params: Promise.resolve({ path: ['note.md'] }),
    })

    expect(response.status).toBe(403)
  })

  it('restores only the touched path when a write fails after changing it', async () => {
    const { repo, repoDir } = await cloneFixture('route-restore')
    activeRepoDir = repoDir
    await materialize(repo)

    const statSpy = vi.spyOn(fs, 'statSync').mockImplementationOnce(() => {
      throw new Error('stat failed')
    })
    try {
      const response = await writeRoute.POST(bodyRequest('/api/fs/write', 'POST', {
        path: 'note.md',
        content: 'BROKEN\n',
        expectedHash: sha256(SEED_NOTE),
      }))
      expect(response.status).toBe(500)
    } finally {
      statSpy.mockRestore()
    }

    expect(await readFile(path.join(repoDir, 'note.md'), 'utf8')).toBe(SEED_NOTE)
    expect((await runGit(repo, ['status', '--porcelain', '--', 'note.md'])).trim()).toBe('')
    expect((await runGit(repo, ['rev-list', '--count', 'HEAD'])).trim()).toBe('1')
  })
})
