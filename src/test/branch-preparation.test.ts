import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { commitAndPublish, type PublishTarget } from '../lib/git/publish'
import { cloneProject, makeGitEnv, prepareDefaultBranch, type GitRepo } from '../lib/git/repo'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-branch-secret-token-987654'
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

async function fixture(name: string): Promise<{
  remoteDir: string
  peerDir: string
  repoDir: string
  repo: GitRepo
  target: PublishTarget
}> {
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
  await cloneProject({ dir: repoDir, remoteUrl: `file://${remoteDir}`, branch: 'main', token: TOKEN })
  // The clone of the app fills the working tree after the clone.
  await git(['checkout', 'HEAD', '--', '.'], repoDir)

  const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', stateDir) }
  return {
    remoteDir,
    peerDir,
    repoDir,
    repo,
    target: { repo, branch: 'main', token: TOKEN, login: LOGIN, stateDir },
  }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-branch-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the branch a commit lands on', () => {
  it('moves a detached HEAD back to the default branch', async () => {
    const f = await fixture('detached-head')

    await git(['checkout', '--detach', 'HEAD'], f.repoDir)
    expect((await git(['rev-parse', '--abbrev-ref', 'HEAD'], f.repoDir)).trim()).toBe('HEAD')

    const prepared = await prepareDefaultBranch(f.repo, 'main')

    expect(prepared.ok).toBe(true)
    expect((await git(['rev-parse', '--abbrev-ref', 'HEAD'], f.repoDir)).trim()).toBe('main')
  })

  it('fast-forwards a branch that fell behind the remote', async () => {
    const f = await fixture('behind-remote')

    // The other writer moves the remote ahead.
    await writeFile(path.join(f.peerDir, 'shared.md'), 'remote\n')
    await commitAll(f.peerDir, 'docs: remote edit')
    await git(['push', 'origin', 'main'], f.peerDir)
    await git(['fetch', 'origin', 'main'], f.repoDir)

    const prepared = await prepareDefaultBranch(f.repo, 'main')

    expect(prepared.ok).toBe(true)
    expect(await subjects(f.repoDir)).toEqual(['chore: seed', 'docs: remote edit'])
  })

  it('never commits on a detached HEAD', async () => {
    const f = await fixture('commit-on-head')

    await git(['checkout', '--detach', 'HEAD'], f.repoDir)
    await writeFile(path.join(f.repoDir, 'note.md'), 'note\n')

    await commitAndPublish(f.target, ['note.md'], 'docs: write note.md')

    const deadline = Date.now() + 20_000
    while (Date.now() < deadline && !(await subjects(f.remoteDir, 'main')).includes('docs: write note.md')) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }

    expect(await subjects(f.remoteDir, 'main')).toContain('docs: write note.md')
    expect((await git(['rev-parse', '--abbrev-ref', 'HEAD'], f.repoDir)).trim()).toBe('main')
  })
})
