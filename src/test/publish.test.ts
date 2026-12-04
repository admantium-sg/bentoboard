import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { commitAndPublish, type PublishTarget } from '../lib/git/publish'
import { makeGitEnv, type GitRepo } from '../lib/git/repo'
import { getSyncStatus } from '../lib/git/status'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-publish-token'
const LOGIN = 'alice'

let root: string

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

interface Fixture {
  remoteDir: string
  peerDir: string
  repoDir: string
  target: PublishTarget
}

/** The clone of the app: shallow, single branch, no checkout. */
async function fixture(name: string): Promise<Fixture> {
  const base = path.join(root, name)
  const remoteDir = path.join(base, 'remote.git')
  const seedDir = path.join(base, 'seed')
  const peerDir = path.join(base, 'peer')
  const repoDir = path.join(base, 'state', 'users', LOGIN, 'repo')
  const stateDir = path.join(base, 'state')

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'shared.md'), 'shared\n')
  await commitAll(seedDir, 'chore: seed')
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)

  await git(['clone', `file://${remoteDir}`, peerDir], root)
  await git(['clone', '--depth', '1', '--single-branch', '--no-checkout', `file://${remoteDir}`, repoDir], root)
  await git(['checkout', 'HEAD', '--', '.'], repoDir)

  const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', stateDir) }

  return {
    remoteDir,
    peerDir,
    repoDir,
    target: { repo, branch: 'main', token: TOKEN, login: LOGIN, stateDir },
  }
}

/** Wait until the remote holds the commit. */
async function waitForRemote(remoteDir: string, subject: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if ((await subjects(remoteDir, 'main')).includes(subject)) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`The remote never got ${subject}`)
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-publish-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the publish of a write', () => {
  it('publishes the commit of the write without waiting for the loop', async () => {
    const f = await fixture('publish-now')

    await writeFile(path.join(f.repoDir, 'note.md'), 'note\n')
    await commitAndPublish(f.target, ['note.md'], 'docs: write note.md')

    await waitForRemote(f.remoteDir, 'docs: write note.md')
    expect(await subjects(f.remoteDir, 'main')).toContain('docs: write note.md')
  })

  it('reports the push in the status of the login', async () => {
    const f = await fixture('publish-status')

    await writeFile(path.join(f.repoDir, 'note.md'), 'note\n')
    await commitAndPublish(f.target, ['note.md'], 'docs: write note.md')

    await waitForRemote(f.remoteDir, 'docs: write note.md')
    expect(getSyncStatus(LOGIN)?.lastResult).toBe('ok')
  })

  it('resets the clone to the remote when the two cannot be merged', async () => {
    const f = await fixture('publish-conflict')

    // The other writer touches the same file.
    await writeFile(path.join(f.peerDir, 'shared.md'), 'remote\n')
    await commitAll(f.peerDir, 'docs: remote edit')
    await git(['push', 'origin', 'main'], f.peerDir)

    // The app touches it as well.
    await writeFile(path.join(f.repoDir, 'shared.md'), 'app\n')
    await commitAndPublish(f.target, ['shared.md'], 'docs: app edit')

    const deadline = Date.now() + 20_000
    while (Date.now() < deadline && getSyncStatus(LOGIN)?.lastResult !== 'reset') {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }

    const status = getSyncStatus(LOGIN)
    expect(status?.lastResult).toBe('reset')
    expect(status?.conflict).toContain('shared.md')

    // The clone follows the remote, the app commit is gone.
    expect(await subjects(f.repoDir)).toEqual(['chore: seed', 'docs: remote edit'])
    expect((await git(['show', 'HEAD:shared.md'], f.repoDir)).trim()).toBe('remote')
    expect((await git(['status', '--porcelain'], f.repoDir)).trim()).toBe('')
  })
})
