import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { changedPaths, cloneProject, makeGitEnv, type GitRepo } from '../lib/git/repo'
import { resetToRemote } from '../lib/git/reset'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-leave-db-secret-token-987654'
const LOGIN = 'alice'

let root: string
let stateDir: string

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function trackedFiles(dir: string): Promise<string[]> {
  const output = await git(['ls-files'], dir)
  return output.split('\n').filter((line) => line !== '')
}

/** The clone of the app: the files of the repository are on the disk. */
async function cloneApp(remoteUrl: string, dir: string): Promise<void> {
  await cloneProject({ dir, remoteUrl, branch: 'main', token: TOKEN })
  await git(['checkout', 'HEAD', '--', '.'], dir)
}

async function createRemote(name: string): Promise<{ remoteUrl: string; seedDir: string }> {
  const base = path.join(root, name)
  const remoteDir = path.join(base, 'site.git')
  const seedDir = path.join(base, 'seed')
  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'note.md'), 'seed note\n')
  await git(['add', '--', '.'], seedDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'],
    seedDir,
  )
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)
  return { remoteUrl: `file://${remoteDir}`, seedDir }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-leave-db-'))
  stateDir = path.join(root, 'state')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('changedPaths', () => {
  it('leaves the database of the leave tracker out of the paths', async () => {
    const { remoteUrl } = await createRemote('filter')
    const repoDir = path.join(root, 'filter-clone')
    await cloneApp(remoteUrl, repoDir)
    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', stateDir) }

    await mkdir(path.join(repoDir, 'bentoboard'), { recursive: true })
    await writeFile(path.join(repoDir, 'bentoboard', '.leave-db.jsonl'), '{"path":"a"}\n')
    await writeFile(path.join(repoDir, 'local.md'), 'local work\n')

    const paths = await changedPaths(repo)

    expect(paths).toContain('local.md')
    expect(paths).not.toContain('bentoboard/.leave-db.jsonl')
  })
})

describe('resetToRemote', () => {
  it('carries the local work over and leaves the database of the leave tracker untracked', async () => {
    const { remoteUrl } = await createRemote('reset')
    const repoDir = path.join(root, 'reset-clone')
    await cloneApp(remoteUrl, repoDir)

    // The bookkeeping of the app and the work of the user sit side by side.
    await mkdir(path.join(repoDir, 'bentoboard'), { recursive: true })
    await writeFile(path.join(repoDir, 'bentoboard', '.leave-db.jsonl'), '{"path":"a"}\n')
    await writeFile(path.join(repoDir, 'local.md'), 'local work\n')

    const result = await resetToRemote({
      repoPath: repoDir,
      branch: 'main',
      token: TOKEN,
      stateDir,
      login: LOGIN,
      carryOver: true,
    })

    expect(result.ok).toBe(true)
    expect(result.warning).toBeUndefined()

    const tracked = await trackedFiles(repoDir)
    expect(tracked).toContain('local.md')
    expect(tracked).not.toContain('bentoboard/.leave-db.jsonl')

    const subject = await git(['log', '-1', '--format=%s'], repoDir)
    expect(subject.trim()).toBe('chore(workspace): restore local work after reset')
  })
})
