import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { listGitHubRepositories } from '../lib/github/repos'
import { cloneProject } from '../lib/git/repo'
import { getConnectStatus, startConnect } from '../lib/git/connect'
import { PHASES } from '../lib/phases'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-task6-secret-token-654321'
const LOGIN = 'alice'
const FOLDERS = ['inbox', 'kanban', 'research', 'skills']
const KEEPS = FOLDERS.map((folder) => `${folder}/.gitkeep`)
const DEFAULT_LANES = PHASES.map((phase) => `kanban/project-default-kanban/${phase}/.gitkeep`)

let root: string
let stateDir: string
let savedStateDir: string | undefined

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

function lines(output: string): string[] {
  return output.trim().split('\n').filter((line) => line !== '').sort()
}

async function gitCommit(dir: string, message: string): Promise<void> {
  await git(['add', '--', '.'], dir)
  await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', message], dir)
}

async function createRemote(name: string, seed: 'none' | 'note' | 'folder' | 'full' | 'project'): Promise<{
  input: Parameters<typeof startConnect>[0]
  remoteDir: string
}> {
  const base = path.join(root, 'remotes', name)
  const remoteDir = path.join(base, 'site.git')
  const seedDir = path.join(root, 'seeds', name)
  await mkdir(path.dirname(remoteDir), { recursive: true })
  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)

  if (seed !== 'none') {
    await git(['init', '--initial-branch=main'], seedDir)
    await writeFile(path.join(seedDir, 'note.md'), 'seed note\n')
    if (seed === 'folder') {
      await mkdir(path.join(seedDir, 'kanban'))
      await writeFile(path.join(seedDir, 'kanban', 'existing.md'), 'keep me\n')
    }
    if (seed === 'full') {
      for (const folder of FOLDERS) {
        await mkdir(path.join(seedDir, folder))
        await writeFile(path.join(seedDir, folder, 'kept.md'), `keep ${folder}\n`)
      }
    }
    if (seed === 'project') {
      const backlog = path.join(seedDir, 'kanban', 'demo', 'backlog')
      await mkdir(backlog, { recursive: true })
      await writeFile(path.join(backlog, 'DEMO-001-one.md'), '# DEMO-001 One\n')
    }
    await gitCommit(seedDir, 'chore: seed')
    await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
    await git(['push', 'origin', 'main'], seedDir)
  }

  return {
    input: {
      login: LOGIN,
      repoId: 42,
      repoFullName: 'site',
      defaultBranch: 'main',
      token: TOKEN,
      stateDir: path.join(stateDir, name),
      remoteBaseUrl: `file://${base}`,
    },
    remoteDir,
  }
}

function remoteUrlFor(input: Parameters<typeof startConnect>[0]): string {
  return `${input.remoteBaseUrl}/${input.repoFullName}.git`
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
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-connect-'))
  stateDir = path.join(root, 'state')
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  await mkdir(path.join(root, 'decoy'))
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'decoy')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  await rm(root, { recursive: true, force: true })
})

describe('startConnect', () => {
  it('adds the four folders in one commit when the repository has no layout', async () => {
    const { input } = await createRemote('fresh', 'note')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(status).toEqual({ stage: 'done', project: 'site' })
    expect(lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))).toEqual(
      lines([...KEEPS, 'note.md', ...DEFAULT_LANES].join('\n'))
    )
    expect((await git(['show', '-s', '--format=%s', 'HEAD'], repoDir)).trim()).toBe('chore: add workspace folders')
    expect(lines(await git(['show', '--name-only', '--format=', 'HEAD'], repoDir))).toEqual(lines([...KEEPS, ...DEFAULT_LANES].join('\n')))
    expect((await git(['rev-list', '--count', 'HEAD'], repoDir)).trim()).toBe('2')
  })

  it('adds only the three missing folders and keeps the existing one', async () => {
    const { input } = await createRemote('partial', 'folder')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(lines(await git(['show', '--name-only', '--format=', 'HEAD'], repoDir))).toEqual(
      lines(['inbox/.gitkeep', 'research/.gitkeep', 'skills/.gitkeep', ...DEFAULT_LANES].join('\n'))
    )
    expect((await git(['show', 'HEAD:kanban/existing.md'], repoDir)).trim()).toBe('keep me')
    expect(lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))).toEqual(
      lines(['inbox/.gitkeep', 'kanban/existing.md', 'note.md', 'research/.gitkeep', 'skills/.gitkeep', ...DEFAULT_LANES].join('\n'))
    )
  })

  it('checks the repository out so its files reach the working tree', async () => {
    const { input } = await createRemote('checkout', 'full')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(await readFile(path.join(repoDir, 'note.md'), 'utf8')).toBe('seed note\n')
    expect(await readFile(path.join(repoDir, 'kanban', 'kept.md'), 'utf8')).toBe('keep kanban\n')
  })

  it('initializes an empty bare repository with one commit and the four folders', async () => {
    const { input, remoteDir } = await createRemote('empty', 'none')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(status.stage).toBe('done')
    expect((await git(['rev-list', '--count', 'main'], remoteDir)).trim()).toBe('1')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'main'], remoteDir))
    expect(tree.filter((path) => !path.startsWith('kanban/project-default-kanban/'))).toEqual(KEEPS)
    expect(tree.filter((path) => path.startsWith('kanban/project-default-kanban/'))).toHaveLength(8)
    expect((await git(['rev-list', '--count', 'HEAD'], repoDir)).trim()).toBe('1')
  })

  it('creates the default kanban project with one folder per status in an empty repository', async () => {
    const { input, remoteDir } = await createRemote('default-kanban', 'none')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')
    const lanes = lines(await git(['ls-tree', '-r', '--name-only', 'main'], remoteDir))
      .filter((path) => path.startsWith('kanban/project-default-kanban/'))

    expect(lanes).toEqual([
      'kanban/project-default-kanban/backlog/.gitkeep',
      'kanban/project-default-kanban/blocked/.gitkeep',
      'kanban/project-default-kanban/cancelled/.gitkeep',
      'kanban/project-default-kanban/done/.gitkeep',
      'kanban/project-default-kanban/in-progress/.gitkeep',
      'kanban/project-default-kanban/in-review/.gitkeep',
      'kanban/project-default-kanban/pull-request/.gitkeep',
      'kanban/project-default-kanban/to-do/.gitkeep',
    ])
    expect(await readFile(path.join(repoDir, 'kanban', 'project-default-kanban', 'backlog', '.gitkeep'), 'utf8')).toBe('')
  })

  it('adds every missing status folder to an existing project', async () => {
    const { input } = await createRemote('project-phases', 'project')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))
    const phases = tree
      .filter((entry) => entry.startsWith('kanban/demo/'))
      .map((entry) => entry.split('/')[2])

    expect(phases).toEqual([
      'backlog', 'blocked', 'cancelled', 'done',
      'in-progress', 'in-review', 'pull-request', 'to-do',
    ])
    expect(tree.filter((entry) => entry.startsWith('kanban/project-default-kanban/'))).toEqual([])
  })

  it('reports cloning before the job finishes and done after publishing', async () => {
    const { input } = await createRemote('status', 'note')

    const running = startConnect(input)
    expect(getConnectStatus(LOGIN).stage).toBe('cloning')

    await expect(running).resolves.toEqual({ stage: 'done', project: 'site' })
    expect(getConnectStatus(LOGIN)).toEqual({ stage: 'done', project: 'site' })
  })

  it('keeps the token out of the clone URL, config, files and status', async () => {
    const { input } = await createRemote('secret', 'note')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(input.remoteBaseUrl).not.toContain(TOKEN)
    expect(await git(['remote', '-v'], repoDir)).not.toContain(TOKEN)
    expect(await readFile(path.join(repoDir, '.git', 'config'), 'utf8')).not.toContain(TOKEN)
    for (const file of await filesUnder(repoDir)) {
      expect(await readFile(file, 'utf8')).not.toContain(TOKEN)
    }
    expect(JSON.stringify(status)).not.toContain(TOKEN)
  })

  it('connects a project whose GitHub API response has no default branch', async () => {
    const { input } = await createRemote('missing-branch', 'note')
    const fetchImpl: typeof fetch = async () => new Response(JSON.stringify([{
      id: 42,
      full_name: 'alice/site',
      name: 'Site',
      html_url: 'https://github.example/alice/site',
    }]), { status: 200, headers: { 'content-type': 'application/json' } })
    const repositories = await listGitHubRepositories({
      token: input.token,
      baseUrl: 'https://api.github.example',
      fetchImpl,
    })

    const status = await startConnect({ ...input, defaultBranch: repositories[0]?.defaultBranch ?? '' })

    expect(repositories[0]?.defaultBranch).toBe('main')
    expect(status.stage).toBe('done')
    expect((await git(['rev-parse', '--abbrev-ref', 'HEAD'], path.join(input.stateDir, 'users', LOGIN, 'repo'))).trim()).toBe('main')
  })

  it('resumes a retry from a clone with unpushed local commits', async () => {
    const { input, remoteDir } = await createRemote('retry-resume', 'note')
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')
    await cloneProject({
      dir: repoDir,
      remoteUrl: remoteUrlFor(input),
      branch: input.defaultBranch,
      token: input.token,
    })
    await writeFile(path.join(repoDir, 'local.md'), 'local work\n')
    await git(['add', '--', 'local.md'], repoDir)
    await git([
      '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example',
      'commit', '-m', 'feat: local work', '--', 'local.md',
    ], repoDir)

    const status = await startConnect(input)

    expect(status.stage).toBe('done')
    expect((await git(['show', 'HEAD:local.md'], repoDir)).trim()).toBe('local work')
    expect((await git(['show', 'main:local.md'], remoteDir)).trim()).toBe('local work')
    expect(lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))).toEqual(
      lines([...KEEPS, 'local.md', 'note.md', ...DEFAULT_LANES].join('\n'))
    )
  })

  it('moves a clone with a different origin aside before retrying', async () => {
    const { input } = await createRemote('retry-swap', 'note')
    const { input: other } = await createRemote('retry-other', 'note')
    const userDir = path.join(input.stateDir, 'users', LOGIN)
    const repoDir = path.join(userDir, 'repo')
    await cloneProject({
      dir: repoDir,
      remoteUrl: remoteUrlFor(other),
      branch: other.defaultBranch,
      token: other.token,
    })

    const status = await startConnect(input)

    expect(status.stage).toBe('done')
    expect((await git(['remote', 'get-url', 'origin'], repoDir)).trim()).toBe(remoteUrlFor(input))
    const moved = (await readdir(userDir)).filter((name) => name !== 'repo')
    expect(moved).toHaveLength(1)
    expect(await readdir(path.join(userDir, moved[0] ?? ''))).toContain('.git')
  })

  it('uses the state directory it is given for the clone and the askpass script', async () => {
    const { input } = await createRemote('state-dir', 'note')

    await startConnect(input)

    expect(await readdir(path.join(input.stateDir, 'users', LOGIN, 'repo'))).toContain('.git')
    expect(await readdir(input.stateDir)).toContain('askpass.sh')
    expect(await readdir(path.join(root, 'decoy'))).toEqual([])
  })
})
