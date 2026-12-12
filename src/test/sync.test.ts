import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/github', () => ({
  SESSION_COOKIE: 'bb_session',
  authStore: () => ({
    userForToken: async (token: string) => (
      token === 'good-session' ? { login: 'alice' } : null
    ),
  }),
}))
vi.mock('@/lib/git/config', () => ({
  loadConfig: () => ({
    stateDir: process.env.BENTOBOARD_STATE_DIR ?? '/tmp/bentoboard-sync-unused',
    pushIntervalMs: 300000,
  }),
}))

import type { ConnectionRecord } from '../lib/auth/session-store'
import { getSyncStatus, syncConnection } from '../lib/git/sync'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-sync-secret-token-987654'
const LOGIN = 'alice'

let root: string
let savedStateDir: string | undefined
let statusRoute: typeof import('../app/api/git/status/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function commitAll(dir: string, message: string): Promise<void> {
  await git(['add', '--', '.'], dir)
  await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', message], dir)
}

async function subjects(dir: string, revision = 'HEAD'): Promise<string[]> {
  const output = await git(['log', '--reverse', '--format=%s', revision], dir)
  return output.split('\n').filter((line) => line !== '')
}

async function treePaths(dir: string, revision: string): Promise<string[]> {
  const output = await git(['ls-tree', '-r', '--name-only', revision], dir)
  return output.split('\n').filter((line) => line !== '').sort()
}

async function fixture(name: string): Promise<{
  connection: ConnectionRecord
  remoteDir: string
  repoDir: string
}> {
  const base = path.join(root, name)
  const remoteDir = path.join(base, 'site.git')
  const seedDir = path.join(base, 'seed')
  const stateDir = path.join(base, 'state')
  const repoDir = path.join(stateDir, 'users', LOGIN, 'repo')

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'shared.md'), 'shared\n')
  await commitAll(seedDir, 'chore: seed')
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)
  await git(['clone', `file://${remoteDir}`, repoDir], root)

  return {
    connection: {
      githubRepoId: 7,
      repoFullName: 'site',
      defaultBranch: 'main',
      repoPath: repoDir,
      githubToken: TOKEN,
    },
    remoteDir,
    repoDir,
  }
}

async function peerClone(name: string, remoteDir: string): Promise<string> {
  const dir = path.join(root, name, 'peer')
  await git(['clone', `file://${remoteDir}`, dir], root)
  return dir
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-sync-'))
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'decoy-state')
  statusRoute = await import('../app/api/git/status/route')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  await rm(root, { recursive: true, force: true })
})

describe('syncConnection', () => {
  it('pushes two local commits in one cycle', async () => {
    const { connection, remoteDir, repoDir } = await fixture('push-two')
    await writeFile(path.join(repoDir, 'a.md'), 'a\n')
    await commitAll(repoDir, 'docs: add a')
    await writeFile(path.join(repoDir, 'b.md'), 'b\n')
    await commitAll(repoDir, 'docs: add b')

    const status = await syncConnection(connection)

    expect(status.lastResult).toBe('ok')
    expect(status.ahead).toBe(0)
    expect(status.branch).toBe('main')
    expect(status.repoPath).toBe(repoDir)
    expect(status.lastPushAt).not.toBeNull()
    expect(getSyncStatus(LOGIN)).toEqual(status)
    expect(await subjects(remoteDir, 'main')).toEqual([
      'chore: seed', 'docs: add a', 'docs: add b',
    ])
    expect(await treePaths(remoteDir, 'main')).toEqual(['a.md', 'b.md', 'shared.md'])
    expect(await git(['remote', '-v'], repoDir)).not.toContain(TOKEN)
    expect(await readFile(path.join(repoDir, '.git', 'config'), 'utf8')).not.toContain(TOKEN)
    expect(JSON.stringify(status)).not.toContain(TOKEN)
  })

  it('keeps the leave tracker database out of the repository', async () => {
    const { connection, remoteDir, repoDir } = await fixture('leave-db')
    await mkdir(path.join(repoDir, 'bentoboard'), { recursive: true })
    await writeFile(path.join(repoDir, 'bentoboard', '.leave-db.jsonl'), '{"path":"a.md"}\n')
    await writeFile(path.join(repoDir, 'note.md'), 'note\n')

    const status = await syncConnection(connection)

    expect(status.lastResult).toBe('ok')
    expect(await treePaths(remoteDir, 'main')).toEqual(['note.md', 'shared.md'])
  })

  it('rebases onto a changed remote without dropping local commits', async () => {
    const { connection, remoteDir, repoDir } = await fixture('rebase')
    await writeFile(path.join(repoDir, 'a.md'), 'a\n')
    await commitAll(repoDir, 'docs: add a')
    await syncConnection(connection)

    const peerDir = await peerClone('rebase-peer', remoteDir)
    await writeFile(path.join(peerDir, 'remote.md'), 'remote\n')
    await commitAll(peerDir, 'docs: remote note')
    await git(['push', 'origin', 'main'], peerDir)

    await writeFile(path.join(repoDir, 'b.md'), 'b\n')
    await commitAll(repoDir, 'docs: add b')

    const status = await syncConnection(connection)

    expect(status.lastResult).toBe('ok')
    expect(status.ahead).toBe(0)
    expect(await subjects(remoteDir, 'main')).toEqual([
      'chore: seed', 'docs: add a', 'docs: remote note', 'docs: add b',
    ])
    expect(await readFile(path.join(repoDir, 'remote.md'), 'utf8')).toBe('remote\n')
    expect(await readFile(path.join(repoDir, 'b.md'), 'utf8')).toBe('b\n')
  })

  it('keeps a local commit whose patch is already upstream', async () => {
    const { connection, remoteDir, repoDir } = await fixture('duplicate-patch')
    await writeFile(path.join(repoDir, 'duplicate.md'), 'duplicate\n')
    await commitAll(repoDir, 'docs: local duplicate')

    const peerDir = await peerClone('duplicate-patch-peer', remoteDir)
    await writeFile(path.join(peerDir, 'duplicate.md'), 'duplicate\n')
    await commitAll(peerDir, 'docs: peer duplicate')
    await git(['push', 'origin', 'main'], peerDir)

    const status = await syncConnection(connection)

    expect(status.lastResult).toBe('ok')
    expect(status.ahead).toBe(0)
    expect(await subjects(repoDir)).toEqual([
      'chore: seed', 'docs: peer duplicate', 'docs: local duplicate',
    ])
    expect(await subjects(remoteDir, 'main')).toEqual([
      'chore: seed', 'docs: peer duplicate', 'docs: local duplicate',
    ])
    expect(await readFile(path.join(repoDir, 'duplicate.md'), 'utf8')).toBe('duplicate\n')
  })

  it('resets the clone to the remote when the two cannot be merged', async () => {
    const { connection, remoteDir, repoDir } = await fixture('conflict')
    await writeFile(path.join(repoDir, 'shared.md'), 'local\n')
    await commitAll(repoDir, 'docs: local edit')
    await syncConnection(connection)

    const peerDir = await peerClone('conflict-peer', remoteDir)
    await writeFile(path.join(peerDir, 'shared.md'), 'remote\n')
    await commitAll(peerDir, 'docs: remote edit')
    await git(['push', 'origin', 'main'], peerDir)

    await writeFile(path.join(repoDir, 'shared.md'), 'local again\n')
    await commitAll(repoDir, 'docs: local again')

    const status = await syncConnection(connection)

    // The remote is the source of truth: the clone follows it.
    expect(status.lastResult).toBe('reset')
    expect(status.conflict).toContain('shared.md')
    expect(await subjects(remoteDir, 'main')).toEqual([
      'chore: seed', 'docs: local edit', 'docs: remote edit',
    ])
    expect((await git(['show', 'main:shared.md'], remoteDir)).trim()).toBe('remote')

    // The clone is the remote now, the local commits are gone.
    expect(await subjects(repoDir)).toEqual([
      'chore: seed', 'docs: local edit', 'docs: remote edit',
    ])
    expect((await git(['show', 'HEAD:shared.md'], repoDir)).trim()).toBe('remote')
    expect((await git(['status', '--porcelain'], repoDir)).trim()).toBe('')
  })

  it('keeps working after a reset', async () => {
    const { connection, remoteDir, repoDir } = await fixture('conflict-then-ok')
    await writeFile(path.join(repoDir, 'shared.md'), 'local\n')
    await commitAll(repoDir, 'docs: local edit')
    await syncConnection(connection)

    const peerDir = await peerClone('conflict-then-ok-peer', remoteDir)
    await writeFile(path.join(peerDir, 'shared.md'), 'remote\n')
    await commitAll(peerDir, 'docs: remote edit')
    await git(['push', 'origin', 'main'], peerDir)

    await writeFile(path.join(repoDir, 'shared.md'), 'local again\n')
    await commitAll(repoDir, 'docs: local again')

    expect((await syncConnection(connection)).lastResult).toBe('reset')

    // The next cycle works again.
    await writeFile(path.join(repoDir, 'after.md'), 'after\n')
    await commitAll(repoDir, 'docs: after the reset')

    const status = await syncConnection(connection)

    expect(status.lastResult).toBe('ok')
    expect(await subjects(remoteDir, 'main')).toContain('docs: after the reset')
  })

  it('commits untracked paths as one external-changes commit before pushing', async () => {
    const { connection, remoteDir, repoDir } = await fixture('residue')
    await writeFile(path.join(repoDir, 'a.md'), 'a\n')
    await writeFile(path.join(repoDir, 'b.md'), 'b\n')
    await writeFile(path.join(repoDir, 'c note.md'), 'c\n')

    const status = await syncConnection(connection)

    expect(status.lastResult).toBe('ok')
    expect((await git(['show', '-s', '--format=%s', 'main'], remoteDir)).trim()).toBe(
      'workspace: external changes'
    )
    expect((await git(['show', '--name-only', '--format=', 'main'], remoteDir)).trim().split('\n').sort()).toEqual([
      'a.md', 'b.md', 'c note.md',
    ])
    expect((await git(['status', '--porcelain'], repoDir)).trim()).toBe('')
  })
})

describe('register', () => {
  it('starts one timer using the configured push interval', async () => {
    vi.useFakeTimers()
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
    Reflect.deleteProperty(globalThis, '__bentoboardPushLoopStarted')

    try {
      const { register } = await import('../instrumentation')
      await register()
      await register()

      expect(setIntervalSpy).toHaveBeenCalledTimes(1)
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 300000)
    } finally {
      Reflect.deleteProperty(globalThis, '__bentoboardPushLoopStarted')
      setIntervalSpy.mockRestore()
      vi.useRealTimers()
    }
  })
})

describe('GET /api/git/status', () => {
  it('rejects a request without a session', async () => {
    const response = await statusRoute.GET(new NextRequest('http://localhost/api/git/status'))
    expect(response.status).toBe(401)
  })

  it('returns the signed-in user status', async () => {
    const { connection } = await fixture('status-route')
    await syncConnection(connection)

    const response = await statusRoute.GET(new NextRequest('http://localhost/api/git/status', {
      headers: { cookie: 'bb_session=good-session' },
    }))

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ branch: 'main', lastResult: 'ok' })
  })
})
