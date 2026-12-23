import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, makeGitEnv, readRepositoryFile, runGit, type GitRepo } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-raw-secret-token-654'
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

let root: string
let repoDir: string
let rawRoute: typeof import('../app/api/fs/raw/route')
let imagesRoute: typeof import('../app/api/fs/images/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/** A clone of a repository with one note and one image in its assets folder. */
async function cloneFixture(name: string): Promise<void> {
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  const cloneDir = path.join(root, `${name}-clone`)

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'note.md'), '# The note\n')
  await mkdir(path.join(seedDir, 'note.assets'), { recursive: true })
  await writeFile(path.join(seedDir, 'note.assets', 'photo.png'), PNG)
  // The path of the note of the evidence: a folder in a folder and a file name with dots.
  await mkdir(path.join(seedDir, 'bentoboard', 'inbox', 'gear-city.assets'), { recursive: true })
  await writeFile(
    path.join(seedDir, 'bentoboard', 'inbox', 'gear-city.assets', 'Screenshot-2026-12-20-at-17.39.48.png'),
    PNG
  )
  await git(
    ['add', '--', 'note.md', 'note.assets/photo.png', 'bentoboard/inbox/gear-city.assets'],
    seedDir
  )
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
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-raw-'))
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')
  rawRoute = await import('../app/api/fs/raw/route')
  imagesRoute = await import('../app/api/fs/images/route')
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
    getConnection: vi.fn(async () => ({ repoPath: repoDir, githubToken: 'gh-token' })),
  })
})

describe('the bytes of a file of the repository', () => {
  it('are the bytes of the file, with the content type of the file', async () => {
    await cloneFixture('raw-image')

    const response = await rawRoute.GET(request('note.assets/photo.png'))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG)
  })

  it('are the bytes of a picture in a folder in a folder', async () => {
    await cloneFixture('raw-nested')

    const response = await rawRoute.GET(
      request('bentoboard/inbox/gear-city.assets/Screenshot-2026-12-20-at-17.39.48.png')
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG)
  })

  it('are 404 for a file that is not there', async () => {
    await cloneFixture('raw-missing')

    const response = await rawRoute.GET(request('note.assets/ghost.png'))
    expect(response.status).toBe(404)
  })

  it('are the bytes of the file that the list of the attachments names', async () => {
    await cloneFixture('raw-list')

    const list = await imagesRoute.GET(
      new NextRequest('http://localhost/api/fs/images?document=note.md', {
        headers: { cookie: 'bb_session=token' },
      })
    )
    const listed = await list.json()
    expect(listed.images.map((image: { path: string }) => image.path)).toEqual(['note.assets/photo.png'])

    const response = await rawRoute.GET(request(listed.images[0].path))
    expect(response.status).toBe(200)
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG)
  })
})

describe('the helper that reads a file of the repository', () => {
  it('gives the bytes of the file and nothing for a path without a file', async () => {
    await cloneFixture('raw-helper')

    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    const file = await readRepositoryFile(repo, 'note.assets/photo.png')
    expect(file).not.toBeNull()
    expect(file?.size).toBe(PNG.length)
    expect(file?.data).toEqual(PNG)
    expect(await readRepositoryFile(repo, 'note.assets/ghost.png')).toBeNull()
  })
})
