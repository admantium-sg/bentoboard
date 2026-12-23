import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

// The read of a blob returns nothing: the tree of the repository says how many
// bytes the file holds, the read hands over none of them.
vi.mock('../lib/git/repo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/git/repo')>()
  return { ...actual, readBlobBytes: vi.fn(async () => Buffer.alloc(0)) }
})

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, makeGitEnv, runGit, type GitRepo } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-broken-blob-token-654'
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

let root: string
let repoDir: string
let rawRoute: typeof import('../app/api/fs/raw/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/** A clone of a repository with one picture in its assets folder. */
async function cloneFixture(): Promise<void> {
  const remoteDir = path.join(root, 'broken.git')
  const seedDir = path.join(root, 'broken-seed')
  const cloneDir = path.join(root, 'broken-clone')

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await mkdir(path.join(seedDir, 'note.assets'), { recursive: true })
  await writeFile(path.join(seedDir, 'note.assets', 'photo.png'), PNG)
  await git(['add', '--', 'note.assets/photo.png'], seedDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'],
    seedDir
  )
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)

  await cloneProject({ dir: cloneDir, remoteUrl: `file://${remoteDir}`, branch: 'main', token: TOKEN })
  const repo: GitRepo = { dir: cloneDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
  await runGit(repo, ['checkout', 'HEAD', '--', '.'])
  repoDir = cloneDir
}

function request(filePath: string): NextRequest {
  return new NextRequest(`http://localhost/api/fs/raw?path=${encodeURIComponent(filePath)}`, {
    headers: { cookie: 'bb_session=token' },
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-broken-blob-'))
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')
  rawRoute = await import('../app/api/fs/raw/route')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.mocked(loadConfig).mockReturnValue({
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    stateDir: path.join(root, 'state'),
    pushIntervalMs: 300000,
  } satisfies GitHubConfig)
  setWorkspaceLookup({
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: repoDir, githubToken: 'gh-token', defaultBranch: 'main' })),
  })
})

describe('a blob that comes back without its bytes', () => {
  it('is an error, not an empty answer with the type of the picture', async () => {
    await cloneFixture()

    const response = await rawRoute.GET(request('note.assets/photo.png'))
    // The tree of the repository says the file holds bytes: an answer of `200`
    // with an empty body shows nothing in the browser and hides the cause.
    expect(response.status).toBe(500)
    expect(response.headers.get('content-type')).toContain('application/json')
    const body = await response.json()
    expect(body.error).toBe('The file could not be read completely')
    expect(body.expected).toBe(PNG.length)
    expect(body.received).toBe(0)
  })
})
