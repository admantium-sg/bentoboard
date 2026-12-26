import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { listGitHubRepositories } from '../lib/github/repos'
import { removeClone } from '../lib/auth/cleanup'
import { cloneProject } from '../lib/git/repo'
import { getConnectStatus, startConnect } from '../lib/git/connect'
import { PHASES } from '../lib/phases'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-task6-secret-token-654321'
const LOGIN = 'alice'
/** The four folders of the workspace, in the folder of the app. */
const FOLDERS = ['inbox', 'projects', 'research', 'skills']
const KEEPS = FOLDERS.map((folder) => `bentoboard/${folder}/.gitkeep`)
/** The registry of the horizons — it comes with every new workspace. */
const HORIZONS = 'bentoboard/horizons.md'
/** The files a new workspace holds. */
const WORKSPACE = [HORIZONS, ...KEEPS]
const DEFAULT_LANES = PHASES.map((phase) => `bentoboard/projects/default/${phase}/.gitkeep`)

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

async function createRemote(name: string, seed: 'none' | 'note' | 'folder' | 'user-projects' | 'full' | 'project' | 'legacy' | 'workspace'): Promise<{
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
      await mkdir(path.join(seedDir, 'projects'))
      await writeFile(path.join(seedDir, 'projects', 'existing.md'), 'keep me\n')
    }
    if (seed === 'user-projects') {
      // A folder of the user that only looks like the board from the outside.
      const notes = path.join(seedDir, 'projects', 'notes')
      await mkdir(notes, { recursive: true })
      await writeFile(path.join(notes, 'readme.md'), 'my notes\n')
    }
    if (seed === 'full') {
      for (const folder of FOLDERS) {
        await mkdir(path.join(seedDir, folder))
        await writeFile(path.join(seedDir, folder, 'kept.md'), `keep ${folder}\n`)
      }
    }
    if (seed === 'project') {
      const backlog = path.join(seedDir, 'projects', 'demo', 'backlog')
      await mkdir(backlog, { recursive: true })
      await writeFile(path.join(backlog, 'DEMO-001-one.md'), '# DEMO-001 One\n')
    }
    if (seed === 'workspace') {
      const backlog = path.join(seedDir, 'bentoboard', 'projects', 'demo', 'backlog')
      await mkdir(backlog, { recursive: true })
      await writeFile(path.join(backlog, 'DEMO-001-one.md'), '# DEMO-001 One\n')
    }
    if (seed === 'legacy') {
      const backlog = path.join(seedDir, 'projects', 'demo', 'backlog')
      await mkdir(backlog, { recursive: true })
      await writeFile(path.join(backlog, 'DEMO-001-one.md'), '# DEMO-001 One\n')
      for (const folder of ['research', 'inbox', 'skills']) {
        await mkdir(path.join(seedDir, folder))
        await writeFile(path.join(seedDir, folder, 'kept.md'), `keep ${folder}\n`)
      }
      await writeFile(path.join(seedDir, '.leave-db.jsonl'), '{"path":"note.md","status":"open"}\n')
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
  it('writes nothing into a repository that already has a board', async () => {
    const { input } = await createRemote('fresh', 'workspace')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(status).toEqual({ stage: 'done', project: 'site' })
    expect(lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))).toEqual(
      lines(['note.md', 'bentoboard/projects/demo/backlog/DEMO-001-one.md'].join('\n'))
    )
    expect((await git(['rev-list', '--count', 'HEAD'], repoDir)).trim()).toBe('1')
    expect(await readdir(repoDir)).not.toContain('inbox')
  })

  it('keeps the folders of the remote as they are', async () => {
    const { input } = await createRemote('partial', 'folder')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    // The folder `projects` of the user holds no board: it stays where it is.
    expect(lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))).toEqual(
      lines(['note.md', 'projects/existing.md', ...WORKSPACE, ...DEFAULT_LANES].join('\n'))
    )
    expect((await git(['show', 'HEAD:projects/existing.md'], repoDir)).trim()).toBe('keep me')
  })

  it('checks the repository out so its files reach the working tree', async () => {
    const { input } = await createRemote('checkout', 'full')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(await readFile(path.join(repoDir, 'note.md'), 'utf8')).toBe('seed note\n')
    expect(await readFile(path.join(repoDir, 'projects', 'kept.md'), 'utf8')).toBe('keep projects\n')
  })

  it('initializes an empty bare repository with one commit and the four folders', async () => {
    const { input, remoteDir } = await createRemote('empty', 'none')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(status.stage).toBe('done')
    expect((await git(['rev-list', '--count', 'main'], remoteDir)).trim()).toBe('1')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'main'], remoteDir))
    expect(tree.filter((path) => !path.startsWith('bentoboard/projects/default/'))).toEqual(
      lines(WORKSPACE.join('\n'))
    )
    expect(tree.filter((path) => path.startsWith('bentoboard/projects/default/'))).toHaveLength(8)
    expect((await git(['rev-list', '--count', 'HEAD'], repoDir)).trim()).toBe('1')
  })

  it('creates the default board project with one folder per status in an empty repository', async () => {
    const { input, remoteDir } = await createRemote('default-kanban', 'none')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')
    const lanes = lines(await git(['ls-tree', '-r', '--name-only', 'main'], remoteDir))
      .filter((path) => path.startsWith('bentoboard/projects/default/'))

    expect(lanes).toEqual([
      'bentoboard/projects/default/backlog/.gitkeep',
      'bentoboard/projects/default/blocked/.gitkeep',
      'bentoboard/projects/default/cancelled/.gitkeep',
      'bentoboard/projects/default/done/.gitkeep',
      'bentoboard/projects/default/in-progress/.gitkeep',
      'bentoboard/projects/default/in-review/.gitkeep',
      'bentoboard/projects/default/pull-request/.gitkeep',
      'bentoboard/projects/default/to-do/.gitkeep',
    ])
    expect(await readFile(path.join(repoDir, 'bentoboard', 'projects', 'default', 'backlog', '.gitkeep'), 'utf8')).toBe('')
  })

  it('creates the default board for a repository that has content but no board', async () => {
    const { input, remoteDir } = await createRemote('no-board', 'note')

    const status = await startConnect(input)

    expect(status.stage).toBe('done')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'main'], remoteDir))
    const lanes = tree.filter((path) => path.startsWith('bentoboard/projects/default/'))
    expect(lanes).toHaveLength(8)
    expect(lanes).toContain('bentoboard/projects/default/backlog/.gitkeep')
    // The four folders of the app live in the folder of the app.
    expect(tree.filter((path) => path.endsWith('/.gitkeep') && path.split('/').length === 3)).toEqual(KEEPS)
  })

  it('leaves the phases of an existing project as they are', async () => {
    const { input } = await createRemote('project-phases', 'workspace')

    await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))
    const phases = tree
      .filter((entry) => entry.startsWith('bentoboard/projects/demo/'))
      .map((entry) => entry.split('/')[3])

    expect(phases).toEqual(['backlog'])
    expect(tree.filter((entry) => entry.startsWith('bentoboard/projects/default/'))).toEqual([])
  })

  it('moves a workspace of the old layout into the folder of the app', async () => {
    const { input } = await createRemote('migrate', 'project')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(status.stage).toBe('done')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))
    expect(tree).toContain('bentoboard/projects/demo/backlog/DEMO-001-one.md')
    expect(tree.some((entry) => entry.startsWith('projects/'))).toBe(false)
    // The move is one commit: the history of the files stays intact.
    expect((await git(['rev-list', '--count', 'HEAD'], repoDir)).trim()).toBe('2')
    expect((await git(['log', '-1', '--format=%s'], repoDir)).trim()).toBe(
      'chore: move the workspace into the bentoboard folder'
    )
    // The file of the ticket is on the disk in its new place.
    expect(
      await readFile(path.join(repoDir, 'bentoboard', 'projects', 'demo', 'backlog', 'DEMO-001-one.md'), 'utf8')
    ).toContain('DEMO-001')
  })

  it('leaves a folder of the user that is named projects alone', async () => {
    const { input, remoteDir } = await createRemote('user-projects', 'user-projects')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(status.stage).toBe('done')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))
    // The folder of the user stays where it is, the app gets its own folder.
    expect(tree).toContain('projects/notes/readme.md')
    expect(tree.some((entry) => entry.startsWith('bentoboard/projects/notes/'))).toBe(false)
    expect(tree.filter((entry) => entry.startsWith('bentoboard/projects/default/'))).toHaveLength(8)
    // The move of the workspace would be a second commit.
    expect((await git(['rev-list', '--count', 'HEAD'], repoDir)).trim()).toBe('2')
    expect((await git(['log', '-1', '--format=%s'], repoDir)).trim()).toBe('chore: add workspace folders')
    expect((await git(['show', 'HEAD:projects/notes/readme.md'], repoDir)).trim()).toBe('my notes')
    expect(lines(await git(['ls-tree', '-r', '--name-only', 'main'], remoteDir))).toContain('projects/notes/readme.md')
  })

  it('moves the folders and the database of a workspace of the old layout', async () => {
    const { input } = await createRemote('migrate-folders', 'legacy')

    const status = await startConnect(input)
    const repoDir = path.join(input.stateDir, 'users', LOGIN, 'repo')

    expect(status.stage).toBe('done')
    const tree = lines(await git(['ls-tree', '-r', '--name-only', 'HEAD'], repoDir))
    expect(tree).toEqual([
      'bentoboard/.leave-db.jsonl',
      'bentoboard/inbox/kept.md',
      'bentoboard/projects/demo/backlog/DEMO-001-one.md',
      'bentoboard/research/kept.md',
      'bentoboard/skills/kept.md',
      'note.md',
    ])
    // The root of the repository holds nothing of the app any more.
    expect(await readdir(repoDir)).not.toContain('projects')
    expect(await readdir(repoDir)).not.toContain('research')
  })

  it('reports cloning before the job finishes and done after publishing', async () => {
    const { input } = await createRemote('status', 'note')

    const running = startConnect(input)
    expect(getConnectStatus(LOGIN).stage).toBe('cloning')

    await expect(running).resolves.toEqual({ stage: 'done', project: 'site' })
    expect(getConnectStatus(LOGIN)).toEqual({ stage: 'done', project: 'site' })
  })

  it('reports an idle state for a login without a connect job', () => {
    // No job ran for this login: the in-memory map has no entry. That is idle, not a
    // failed connection.
    const status = getConnectStatus('nobody')

    expect(status.stage).toBe('idle')
    expect(status.error).toBeUndefined()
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
      lines(['local.md', 'note.md', ...WORKSPACE, ...DEFAULT_LANES].join('\n'))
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
    // The copy that was moved aside is gone. The files of the login stay.
    const leftovers = (await readdir(userDir)).filter((name) =>
      name.startsWith('repo.previous-')
    )
    expect(leftovers).toEqual([])
  })

  it('puts the askpass script into the directory of the login', async () => {
    const { input } = await createRemote('state-dir', 'note')

    await startConnect(input)

    expect(await readdir(path.join(input.stateDir, 'users', LOGIN, 'repo'))).toContain('.git')
    // The script belongs to the login, not to the state directory of everyone.
    expect(await readdir(path.join(input.stateDir, 'users', LOGIN))).toContain('askpass.sh')
    expect(await readdir(input.stateDir)).not.toContain('askpass.sh')
    expect(await readdir(path.join(root, 'decoy'))).toEqual([])
  })

  it('refuses a login with a path segment in it', async () => {
    const { input } = await createRemote('unsafe-login', 'note')

    const status = await startConnect({ ...input, login: '../escape' })

    expect(status.stage).toBe('failed')
    expect(status.error).toContain('login')
    expect(await readdir(path.join(input.stateDir, 'users')).catch(() => [])).not.toContain(
      'escape'
    )
  })

  it('gives two logins the same repository two different clones', async () => {
    const { input } = await createRemote('shared-name', 'note')
    const other = { ...input, login: 'bob' }

    const first = await startConnect(input)
    const second = await startConnect(other)

    expect(first.stage).toBe('done')
    expect(second.stage).toBe('done')

    const aliceRepo = path.join(input.stateDir, 'users', LOGIN, 'repo')
    const bobRepo = path.join(input.stateDir, 'users', 'bob', 'repo')
    expect(aliceRepo).not.toBe(bobRepo)
    expect(await readdir(aliceRepo)).toContain('.git')
    expect(await readdir(bobRepo)).toContain('.git')
  })

  it('leaves the clone of the other login alone when one is deleted', async () => {
    const { input } = await createRemote('delete-one', 'note')
    const other = { ...input, login: 'bob' }

    await startConnect(input)
    await startConnect(other)

    const bobRepo = path.join(input.stateDir, 'users', 'bob', 'repo')
    await removeClone(input.stateDir, LOGIN)

    expect(await readdir(bobRepo)).toContain('.git')
    await expect(readdir(path.join(input.stateDir, 'users', LOGIN, 'repo'))).rejects.toThrow()
  })
})
