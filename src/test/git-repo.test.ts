import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  cloneProject,
  commitPaths,
  fetchBranch,
  lastCommitDates,
  listTree,
  makeGitEnv,
  pushBranch,
  readBlob,
  rebaseOnto,
  runGit,
  type GitRepo,
} from '../lib/git/repo'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-task5-secret-token-987654'
const SEED_NOTE = 'hello from seed\n'
const SEED_SHARED = 'base\n'
const AUTHOR = 'BentoBoard <bentoboard@localhost>'

let root: string
let stateDir: string
let savedStateDir: string | undefined
let savedAuthorName: string | undefined
let savedAuthorEmail: string | undefined

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

async function createRemote(name: string): Promise<{
  remoteDir: string
  remoteUrl: string
  seedDir: string
}> {
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await git(['config', 'gc.auto', '0'], seedDir)
  await writeFile(path.join(seedDir, 'note.md'), SEED_NOTE)
  await writeFile(path.join(seedDir, 'shared.md'), SEED_SHARED)
  await git(['add', '--', 'note.md', 'shared.md'], seedDir)
  await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'], seedDir)
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)
  return { remoteDir, remoteUrl: `file://${remoteDir}`, seedDir }
}

async function cloneFixture(name: string): Promise<{
  repo: GitRepo
  repoDir: string
  remoteDir: string
  remoteUrl: string
  seedDir: string
}> {
  const remote = await createRemote(name)
  const repoDir = path.join(root, `${name}-clone`)
  await cloneProject({
    dir: repoDir,
    remoteUrl: remote.remoteUrl,
    branch: 'main',
    token: TOKEN,
  })
  return {
    ...remote,
    repoDir,
    repo: { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', stateDir) },
  }
}

async function materialize(repo: GitRepo): Promise<void> {
  await runGit(repo, ['checkout', 'HEAD', '--', '.'])
}

async function advanceRemote(seedDir: string, content: string): Promise<string> {
  await writeFile(path.join(seedDir, 'shared.md'), content)
  await git(['add', '--', 'shared.md'], seedDir)
  await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'docs: remote change'], seedDir)
  await git(['push', 'origin', 'main'], seedDir)
  return (await git(['rev-parse', 'HEAD'], seedDir)).trim()
}

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(entries.map(async (entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(full) : [full]
  }))
  return nested.flat()
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-git-repo-'))
  stateDir = path.join(root, 'state')
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = stateDir
  // The identity of the host would change the author of a commit, so it is
  // taken away for the tests of this file.
  savedAuthorName = process.env.BENTOBOARD_GIT_AUTHOR_NAME
  savedAuthorEmail = process.env.BENTOBOARD_GIT_AUTHOR_EMAIL
  delete process.env.BENTOBOARD_GIT_AUTHOR_NAME
  delete process.env.BENTOBOARD_GIT_AUTHOR_EMAIL
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  if (savedAuthorName === undefined) delete process.env.BENTOBOARD_GIT_AUTHOR_NAME
  else process.env.BENTOBOARD_GIT_AUTHOR_NAME = savedAuthorName
  if (savedAuthorEmail === undefined) delete process.env.BENTOBOARD_GIT_AUTHOR_EMAIL
  else process.env.BENTOBOARD_GIT_AUTHOR_EMAIL = savedAuthorEmail
  await rm(root, { recursive: true, force: true })
})

describe('makeGitEnv', () => {
  it('creates a private askpass script that prints the default username', async () => {
    const env = makeGitEnv(TOKEN, 'oauth2', stateDir)
    const askpass = env.GIT_ASKPASS ?? ''

    expect(askpass).not.toBe('')
    expect(env.GIT_TERMINAL_PROMPT).toBe('0')
    expect((await stat(askpass)).mode & 0o777).toBe(0o700)

    // The script runs through the shell of the host: some hosts mount the temp
    // directory without the permission to run a file from it.
    const { stdout } = await execFileAsync('sh', [askpass, "Username for 'https://github.example': "], {
      env: { ...process.env, ...env },
      encoding: 'utf8',
    })
    expect(stdout).toBe('oauth2\n')
  })

  it('prints a supplied username and the token for their prompts', async () => {
    const env = makeGitEnv(TOKEN, 'alice', stateDir)
    const askpass = env.GIT_ASKPASS ?? ''
    const askpassEnv = { ...process.env, ...env }

    const username = await execFileAsync('sh', [askpass, "Username for 'https://github.example': "], {
      env: askpassEnv,
      encoding: 'utf8',
    })
    const password = await execFileAsync('sh', [askpass, "Password for 'https://github.example': "], {
      env: askpassEnv,
      encoding: 'utf8',
    })

    expect(username.stdout).toBe('alice\n')
    expect(password.stdout).toBe(`${TOKEN}\n`)
  })
})

describe('git repository wrapper', () => {
  it('clones the whole history and leaves the working tree empty', async () => {
    const { repo, repoDir } = await cloneFixture('clone-empty')

    expect(await readdir(repoDir)).toEqual(['.git'])
    expect((await runGit(repo, ['rev-parse', '--is-shallow-repository'])).trim()).toBe('false')
  })

  it('clones the commits of the branch, not only the tip', async () => {
    const name = 'clone-history'
    const remoteDir = path.join(root, `${name}.git`)
    const seedDir = path.join(root, `${name}-seed`)
    const repoDir = path.join(root, `${name}-clone`)
    await mkdir(seedDir, { recursive: true })
    await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
    await git(['init', '--initial-branch=main'], seedDir)
    await writeFile(path.join(seedDir, 'note.md'), SEED_NOTE)
    await git(['add', '--', 'note.md'], seedDir)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'], seedDir)
    await writeFile(path.join(seedDir, 'later.md'), '# Later\n')
    await git(['add', '--', 'later.md'], seedDir)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'docs: add a file'], seedDir)
    await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
    await git(['push', 'origin', 'main'], seedDir)

    await cloneProject({ dir: repoDir, remoteUrl: `file://${remoteDir}`, branch: 'main', token: TOKEN })

    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', stateDir) }
    expect((await runGit(repo, ['rev-parse', '--is-shallow-repository'])).trim()).toBe('false')
    expect((await runGit(repo, ['rev-list', '--count', 'HEAD'])).trim()).toBe('2')
    // the file of the first commit keeps its own commit — a shallow clone would
    // only know the tip
    expect((await runGit(repo, ['log', '--format=%s', '--', 'note.md'])).trim()).toBe('chore: seed')
  })

  it('pushes a repository that was cloned shallow by an older version', async () => {
    const { repo, repoDir, remoteDir } = await cloneFixture('clone-shallow')
    // an older version of the app cloned the repository shallow
    await git(['fetch', '--depth', '1', 'origin', 'main'], repoDir)
    await git(['reset', '--hard', 'FETCH_HEAD'], repoDir)
    expect((await runGit(repo, ['rev-parse', '--is-shallow-repository'])).trim()).toBe('true')

    await writeFile(path.join(repoDir, 'local.md'), '# Local\n')
    await git(['add', '--', 'local.md'], repoDir)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'docs: local change'], repoDir)
    await pushBranch(repo, 'main')

    expect((await git(['rev-parse', 'main'], remoteDir)).trim()).toBe(
      (await runGit(repo, ['rev-parse', 'HEAD'])).trim()
    )
    // the push filled the history of the shallow clone
    expect((await runGit(repo, ['rev-parse', '--is-shallow-repository'])).trim()).toBe('false')
  })

  it('lists tree entries without materializing files', async () => {
    const { repo, repoDir, seedDir } = await cloneFixture('list-tree')
    const noteOid = (await git(['rev-parse', 'HEAD:note.md'], seedDir)).trim()

    const entries = await listTree(repo, 'HEAD', '')

    expect(entries).toEqual([
      { mode: '100644', type: 'blob', oid: noteOid, size: 16, path: 'note.md' },
      {
        mode: '100644',
        type: 'blob',
        oid: expect.stringMatching(/^[0-9a-f]{40}$/),
        size: 5,
        path: 'shared.md',
      },
    ])
    expect(await readdir(repoDir)).toEqual(['.git'])
  })

  it('reads a blob by oid from the object store', async () => {
    const { repo, seedDir } = await cloneFixture('read-blob')
    const oid = (await git(['rev-parse', 'HEAD:note.md'], seedDir)).trim()

    expect(await readBlob(repo, oid)).toBe(SEED_NOTE)
  })

  it('reports the date of the last commit that touched a path', async () => {
    const { repo, repoDir } = await cloneFixture('last-dates')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'note.md'), 'changed note\n')
    await git(['add', '--', 'note.md'], repoDir)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'docs: change the note'], repoDir)

    const dates = await lastCommitDates(repo, '')

    // The dates are in UTC, so the browser and the server read the same string.
    expect(dates.get('note.md')).toBe(new Date((await git(['show', '-s', '--format=%cI', 'HEAD'], repoDir)).trim()).toISOString())
    expect(dates.get('shared.md')).toBe(new Date((await git(['show', '-s', '--format=%cI', 'HEAD^'], repoDir)).trim()).toISOString())
  })

  it('takes the date of a file from the history, not from the working copy', async () => {
    const { repo, repoDir } = await cloneFixture('last-dates-history')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'note.md'), 'changed in the working copy\n')
    const committed = new Date((await git(['show', '-s', '--format=%cI', 'HEAD'], repoDir)).trim()).toISOString()

    const dates = await lastCommitDates(repo, '')

    expect(dates.get('note.md')).toBe(committed)
  })

  it('keeps the dates up to date when a commit comes in', async () => {
    const { repo, repoDir } = await cloneFixture('last-dates-new-commit')
    await materialize(repo)
    const before = await lastCommitDates(repo, '')

    await writeFile(path.join(repoDir, 'later.md'), 'later\n')
    await git(['add', '--', 'later.md'], repoDir)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'docs: add a file'], repoDir)

    const after = await lastCommitDates(repo, '')

    expect(after.get('later.md')).toBe(new Date((await git(['show', '-s', '--format=%cI', 'HEAD'], repoDir)).trim()).toISOString())
    expect(after.get('note.md')).toBe(before.get('note.md'))
  })

  it('limits the date lookup to the commits of a folder', async () => {
    const { repo, repoDir } = await cloneFixture('last-dates-folder')
    await materialize(repo)
    await mkdir(path.join(repoDir, 'inbox'), { recursive: true })
    await writeFile(path.join(repoDir, 'inbox', 'capture.md'), 'capture\n')
    await git(['add', '--', 'inbox/capture.md'], repoDir)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'docs: add a capture'], repoDir)

    const dates = await lastCommitDates(repo, 'inbox')

    expect(dates.has('inbox/capture.md')).toBe(true)
    expect(dates.has('note.md')).toBe(false)
    expect(dates.has('shared.md')).toBe(false)
  })

  it('commits only the listed paths and returns the commit oid', async () => {
    const { repo, repoDir } = await cloneFixture('commit-one')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'a.md'), 'a content\n')
    await writeFile(path.join(repoDir, 'b.md'), 'b content\n')

    const oid = await commitPaths(repo, ['a.md'], 'docs: add a')

    expect(oid).toBe((await runGit(repo, ['rev-parse', 'HEAD'])).trim())
    expect((await runGit(repo, ['show', '--name-only', '--format=', 'HEAD'])).trim()).toBe('a.md')
    expect((await runGit(repo, ['show', '-s', '--format=%an <%ae>', 'HEAD'])).trim()).toBe(AUTHOR)
    expect((await runGit(repo, ['status', '--porcelain', '--', 'b.md'])).trim()).toBe('?? b.md')
  })

  it('returns null when no listed path changed', async () => {
    const { repo } = await cloneFixture('commit-noop')
    await materialize(repo)
    const before = (await runGit(repo, ['rev-parse', 'HEAD'])).trim()

    await expect(commitPaths(repo, ['note.md'], 'docs: no change')).resolves.toBeNull()
    expect((await runGit(repo, ['rev-parse', 'HEAD'])).trim()).toBe(before)
  })

  it('rebases local commits onto a changed remote and keeps them', async () => {
    const { repo, repoDir, seedDir } = await cloneFixture('rebase-ok')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'local.md'), 'local only\n')
    await commitPaths(repo, ['local.md'], 'docs: local note')
    const remoteOid = await advanceRemote(seedDir, 'remote version\n')

    await fetchBranch(repo, 'main')
    await expect(rebaseOnto(repo, 'main')).resolves.toEqual({ ok: true, files: [] })
    expect((await runGit(repo, ['show', '-s', '--format=%s', 'HEAD'])).trim()).toBe('docs: local note')
    expect((await runGit(repo, ['show', 'HEAD:local.md'])).trim()).toBe('local only')
    expect((await runGit(repo, ['rev-parse', 'HEAD^'])).trim()).toBe(remoteOid)
  })

  it('reports the files of a rebase conflict and leaves local commits intact', async () => {
    const { repo, repoDir, seedDir } = await cloneFixture('rebase-conflict')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'shared.md'), 'local version\n')
    const localOid = await commitPaths(repo, ['shared.md'], 'docs: local change')
    await advanceRemote(seedDir, 'remote version\n')

    await fetchBranch(repo, 'main')
    await expect(rebaseOnto(repo, 'main')).resolves.toEqual({ ok: false, files: ['shared.md'] })
    expect((await runGit(repo, ['rev-parse', 'HEAD'])).trim()).toBe(localOid)
    expect((await runGit(repo, ['show', '-s', '--format=%s', 'HEAD'])).trim()).toBe('docs: local change')
    expect((await runGit(repo, ['show', 'HEAD:shared.md'])).trim()).toBe('local version')
  })

  it('pushes local commits and keeps the token out of git surfaces', async () => {
    const { repo, repoDir, remoteDir } = await cloneFixture('push-leak')
    await materialize(repo)
    await writeFile(path.join(repoDir, 'published.md'), 'published\n')
    const oid = await commitPaths(repo, ['published.md'], 'docs: publish')

    await fetchBranch(repo, 'main')
    await pushBranch(repo, 'main')
    expect((await git(['rev-parse', 'main'], remoteDir)).trim()).toBe(oid)

    const stdout = await runGit(repo, ['remote', '-v'])
    expect(stdout).not.toContain(TOKEN)
    expect(await readFile(path.join(repoDir, '.git', 'config'), 'utf8')).not.toContain(TOKEN)
    expect(await git(['log', '--format=%H %s', 'main'], remoteDir)).not.toContain(TOKEN)

    for (const file of await filesUnder(repoDir)) {
      expect(await readFile(file, 'utf8')).not.toContain(TOKEN)
    }

    let stderr = ''
    try {
      await runGit(repo, ['rev-parse', '--verify', 'refs/heads/missing'])
    } catch (error) {
      stderr = String(error)
    }
    expect(stderr).not.toContain(TOKEN)
  })
})
