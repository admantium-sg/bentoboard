import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { startConnect } from '../lib/git/connect'
import { pushBranchWithRetry, runGit, type GitRepo } from '../lib/git/repo'
import { resolveReconnect } from '../lib/git/reconnect'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-reconnect-secret'
const LOGIN = 'alice'

let root: string

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function gitCommit(dir: string, message: string): Promise<void> {
  await git(['add', '--', '.'], dir)
  await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', message], dir)
}

interface Remote {
  input: Parameters<typeof startConnect>[0]
  remoteDir: string
  repoDir: string
  seedDir: string
}

async function createRemote(name: string, seed: 'none' | 'note' | 'board'): Promise<Remote> {
  const base = path.join(root, 'remotes', name)
  const remoteDir = path.join(base, 'site.git')
  const seedDir = path.join(root, 'seeds', name)
  await mkdir(path.dirname(remoteDir), { recursive: true })
  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)

  if (seed !== 'none') {
    await git(['init', '--initial-branch=main'], seedDir)
    await writeFile(path.join(seedDir, 'note.md'), 'seed note\n')
    if (seed === 'board') {
      await mkdir(path.join(seedDir, 'bentoboard', 'projects', 'demo', 'backlog'), { recursive: true })
      await writeFile(path.join(seedDir, 'bentoboard', 'projects', 'demo', 'backlog', 'DEMO-001-one.md'), '# DEMO-001 One\n')
    }
    await gitCommit(seedDir, 'chore: seed')
    await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
    await git(['push', 'origin', 'main'], seedDir)
  }

  const input = {
    login: LOGIN,
    repoId: 42,
    repoFullName: 'site',
    defaultBranch: 'main',
    token: TOKEN,
    stateDir: path.join(root, 'state', name),
    remoteBaseUrl: `file://${base}`,
  }

  return { input, remoteDir, repoDir: path.join(input.stateDir, 'users', LOGIN, 'repo'), seedDir }
}

/** A second writer pushes to the remote. */
async function advanceRemote(remote: Remote, file: string, content: string): Promise<void> {
  const other = path.join(root, 'others', path.basename(remote.remoteDir), String(Date.now()))
  await mkdir(path.dirname(other), { recursive: true })
  await git(['clone', `file://${remote.remoteDir}`, other], root)
  await writeFile(path.join(other, file), content)
  await gitCommit(other, `docs: ${file}`)
  await git(['push', 'origin', 'main'], other)
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-reconnect-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('resolveReconnect', () => {
  it('recreates a clone without a commit', () => {
    expect(resolveReconnect({ localTip: null, remoteTip: 'abc', remoteHasExtraCommits: true })).toBe('recreate')
  })

  it('reuses a clone when the remote has no branch', () => {
    expect(resolveReconnect({ localTip: 'abc', remoteTip: null, remoteHasExtraCommits: false })).toBe('reuse')
  })

  it('recreates a clone the remote moved ahead of', () => {
    expect(resolveReconnect({ localTip: 'abc', remoteTip: 'def', remoteHasExtraCommits: true })).toBe('recreate')
  })

  it('reuses a clone that is up to date or ahead', () => {
    expect(resolveReconnect({ localTip: 'abc', remoteTip: 'abc', remoteHasExtraCommits: false })).toBe('reuse')
    expect(resolveReconnect({ localTip: 'def', remoteTip: 'abc', remoteHasExtraCommits: false })).toBe('reuse')
  })
})

describe('reconnect', () => {
  it('succeeds when the remote moved ahead and mirrors the remote', async () => {
    const remote = await createRemote('behind', 'board')
    await startConnect(remote.input)
    await advanceRemote(remote, 'remote-only.md', 'written by someone else\n')

    const status = await startConnect(remote.input)

    expect(status.stage).toBe('done')
    expect(status.error).toBeUndefined()
    expect(await readFile(path.join(remote.repoDir, 'remote-only.md'), 'utf8')).toBe('written by someone else\n')
    const local = (await git(['rev-parse', 'HEAD'], remote.repoDir)).trim()
    const remoteTip = (await git(['rev-parse', 'main'], remote.remoteDir)).trim()
    expect(local).toBe(remoteTip)
  })

  it('keeps the local work of the stale clone', async () => {
    const remote = await createRemote('work', 'board')
    await startConnect(remote.input)
    await writeFile(path.join(remote.repoDir, 'local.md'), 'local work\n')
    await advanceRemote(remote, 'remote-only.md', 'written by someone else\n')

    const status = await startConnect(remote.input)

    expect(status.stage).toBe('done')
    expect(await readFile(path.join(remote.repoDir, 'local.md'), 'utf8')).toBe('local work\n')
    expect((await git(['show', 'main:local.md'], remote.remoteDir)).trim()).toBe('local work')
  })

  it('keeps the local commits of the stale clone', async () => {
    const remote = await createRemote('commits', 'board')
    await startConnect(remote.input)
    await writeFile(path.join(remote.repoDir, 'local.md'), 'local work\n')
    await git(['add', '--', 'local.md'], remote.repoDir)
    await git([
      '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example',
      'commit', '-m', 'feat: local work', '--', 'local.md',
    ], remote.repoDir)
    await advanceRemote(remote, 'remote-only.md', 'written by someone else\n')

    const status = await startConnect(remote.input)

    expect(status.stage).toBe('done')
    expect(await readFile(path.join(remote.repoDir, 'local.md'), 'utf8')).toBe('local work\n')
    expect((await git(['show', 'main:local.md'], remote.remoteDir)).trim()).toBe('local work')
  })

  it('survives a remote that rewrote the same file', async () => {
    const remote = await createRemote('conflict', 'board')
    await startConnect(remote.input)
    await writeFile(path.join(remote.repoDir, 'bentoboard', 'projects', 'demo', 'backlog', 'DEMO-001-one.md'), '# DEMO-001 One\n\nlocal edit\n')
    await advanceRemote(remote, 'bentoboard/projects/demo/backlog/DEMO-001-one.md', '# DEMO-001 One\n\nremote edit\n')

    const status = await startConnect(remote.input)

    expect(status.stage).toBe('done')
    expect(status.error).toBeUndefined()
    // The remote rewrote the file, the local edit cannot be merged: it is kept as a patch.
    expect(status.warning).toContain('patch')
    const deltas = path.join(remote.input.stateDir, 'deltas', LOGIN)
    const patches = await readdir(deltas)
    expect(patches.length).toBeGreaterThan(0)
    expect(await readFile(path.join(deltas, patches[0] ?? '', 'delta.patch'), 'utf8')).toContain('local edit')
  })

  it('leaves no copy of an earlier version behind', async () => {
    const remote = await createRemote('leftovers', 'board')
    const userDir = path.join(remote.input.stateDir, 'users', LOGIN)
    await mkdir(userDir, { recursive: true })
    await mkdir(path.join(userDir, 'repo.previous-1234'), { recursive: true })

    await startConnect(remote.input)

    expect((await readdir(userDir)).filter((name) => name.startsWith('repo.previous-'))).toEqual([])
  })
})

describe('pushBranchWithRetry', () => {
  it('rebases and pushes when the remote moved ahead', async () => {
    const remote = await createRemote('push-retry', 'board')
    await startConnect(remote.input)
    const repo: GitRepo = { dir: remote.repoDir, env: process.env }

    await writeFile(path.join(remote.repoDir, 'local.md'), 'local work\n')
    await git(['add', '--', 'local.md'], remote.repoDir)
    await git([
      '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example',
      'commit', '-m', 'feat: local work', '--', 'local.md',
    ], remote.repoDir)
    await advanceRemote(remote, 'remote-only.md', 'written by someone else\n')

    await pushBranchWithRetry(repo, 'main')

    expect((await git(['show', 'main:local.md'], remote.remoteDir)).trim()).toBe('local work')
    expect((await git(['show', 'main:remote-only.md'], remote.remoteDir)).trim()).toBe('written by someone else')
    expect(await runGit(repo, ['status', '--porcelain'])).toBe('')
  })
})
