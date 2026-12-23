import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, headFile, makeGitEnv, readBlobBytes, readRepositoryFile, runGit, type GitRepo } from '../lib/git/repo'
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
  // The three assets of the note of the evidence, with their exact names.
  for (const name of [
    'Screenshot-2026-12-22-at-08.39.38-1.png',
    'Screenshot-2026-12-22-at-08.39.38.png',
    'Screenshot-2026-12-23-at-07.20.46.png',
  ]) {
    await writeFile(path.join(seedDir, 'bentoboard', 'inbox', 'gear-city.assets', name), PNG)
  }
  await writeFile(path.join(seedDir, 'bentoboard', 'inbox', 'image-test.md'), '# Image-Test\n')
  await mkdir(path.join(seedDir, 'bentoboard', 'inbox', 'image-test.assets'), { recursive: true })
  await writeFile(
    path.join(seedDir, 'bentoboard', 'inbox', 'image-test.assets', 'Screenshot-2026-12-22-at-08.34.38.png'),
    PNG
  )
  await git(
    [
      'add',
      '--',
      'note.md',
      'note.assets/photo.png',
      'bentoboard/inbox/gear-city.assets',
      'bentoboard/inbox/image-test.md',
      'bentoboard/inbox/image-test.assets',
    ],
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
    getConnection: vi.fn(async () => ({ repoPath: repoDir, githubToken: 'gh-token', defaultBranch: 'main' })),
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

  it('are the bytes of a binary file, unchanged', async () => {
    // Every byte value, so a read that goes through a string loses them.
    const binary = Buffer.from(Array.from({ length: 256 }, (_, index) => index))
    await cloneFixture('raw-binary')

    await writeFile(path.join(repoDir, 'note.assets', 'binary.bin'), binary)
    await git(['add', '--', 'note.assets/binary.bin'], repoDir)
    await git(
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'fs: the binary file'],
      repoDir
    )

    const response = await rawRoute.GET(request('note.assets/binary.bin'))
    expect(response.status).toBe(200)
    expect(Buffer.from(await response.arrayBuffer())).toEqual(binary)
  })

  it('name how many bytes they are', async () => {
    await cloneFixture('raw-count')

    const response = await rawRoute.GET(request('note.assets/photo.png'))
    expect(response.status).toBe(200)
    expect(response.headers.get('x-bb-file-bytes')).toBe(String(PNG.length))
  })

  it('refuse a blob that is bigger than the limit', async () => {
    // The bytes of a blob are read into the memory of the server: a blob that
    // is bigger than the limit is refused instead of filling it.
    await cloneFixture('raw-limit')

    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    const head = await headFile(repo, 'note.assets/photo.png')
    if (head === null) throw new Error('the fixture holds no picture')

    await expect(readBlobBytes(repo, head.oid, 4)).rejects.toThrow(/bigger than 4 bytes/)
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

  it('are the bytes of the exact image-test file that the list of the attachments names', async () => {
    await cloneFixture('raw-list')

    const list = await imagesRoute.GET(
      new NextRequest(
        'http://localhost/api/fs/images?document=bentoboard%2Finbox%2Fimage-test.md',
        { headers: { cookie: 'bb_session=token' } }
      )
    )
    const listed = await list.json()
    const imagePath = 'bentoboard/inbox/image-test.assets/Screenshot-2026-12-22-at-08.34.38.png'
    expect(listed.images.map((image: { path: string }) => image.path)).toEqual([imagePath])

    const response = await rawRoute.GET(request(listed.images[0].path))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG)
  })
})

describe('the workspace of the deployed app, behind a symlink', () => {
  it('serves the bytes of the file that the list of the attachments names', async () => {
    await cloneFixture('raw-symlink')

    // The workspace of the deployed app is reached through a symlink: the data
    // directory is a link into the volume of the host.
    const link = path.join(root, 'raw-symlink-workspace')
    await symlink(repoDir, link)
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: link, githubToken: 'gh-token', defaultBranch: 'main' })),
    })

    const list = await imagesRoute.GET(
      new NextRequest(
        'http://localhost/api/fs/images?document=bentoboard%2Finbox%2Fgear-city.md',
        { headers: { cookie: 'bb_session=token' } }
      )
    )
    const listed = await list.json()
    const paths: string[] = listed.images.map((image: { path: string }) => image.path)
    const assets = [
      'bentoboard/inbox/gear-city.assets/Screenshot-2026-12-22-at-08.39.38-1.png',
      'bentoboard/inbox/gear-city.assets/Screenshot-2026-12-22-at-08.39.38.png',
      'bentoboard/inbox/gear-city.assets/Screenshot-2026-12-23-at-07.20.46.png',
    ]
    // The path of the list is the path in the repository: it does not climb out of it.
    expect(paths.every((imagePath) => !imagePath.includes('..'))).toBe(true)
    expect(paths).toEqual(expect.arrayContaining(assets))

    for (const imagePath of assets) {
      const response = await rawRoute.GET(request(imagePath))
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('image/png')
      expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG)
    }
  })
})

describe('a clone whose HEAD is behind the branch', () => {
  it('names the file of the remote ref and serves its bytes', async () => {
    // The clone of the deployed app: `--no-checkout`, so the working copy holds
    // nothing, and the commit of the branch is not the commit of the clone.
    const remoteDir = path.join(root, 'behind.git')
    const seedDir = path.join(root, 'behind-seed')
    const cloneDir = path.join(root, 'behind-clone')

    await mkdir(seedDir, { recursive: true })
    await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
    await git(['init', '--initial-branch=main'], seedDir)
    await mkdir(path.join(seedDir, 'bentoboard', 'inbox'), { recursive: true })
    await writeFile(path.join(seedDir, 'bentoboard', 'inbox', 'image-test.md'), '# Image-Test\n')
    await git(['add', '--', 'bentoboard/inbox/image-test.md'], seedDir)
    await git(
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'],
      seedDir
    )
    await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
    await git(['push', 'origin', 'main'], seedDir)

    await cloneProject({ dir: cloneDir, remoteUrl: `file://${remoteDir}`, branch: 'main', token: TOKEN })

    // The asset is pushed after the clone was made: the branch holds it, the
    // `HEAD` of the clone does not.
    await mkdir(path.join(seedDir, 'bentoboard', 'inbox', 'image-test.assets'), { recursive: true })
    await writeFile(
      path.join(seedDir, 'bentoboard', 'inbox', 'image-test.assets', 'Screenshot-2026-12-22-at-08.34.38.png'),
      PNG
    )
    await git(['add', '--', 'bentoboard/inbox/image-test.assets'], seedDir)
    await git(
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'fs: upload the asset'],
      seedDir
    )
    await git(['push', 'origin', 'main'], seedDir)
    await git(['fetch', 'origin', 'main'], cloneDir)

    repoDir = cloneDir
    const head = await git(['rev-parse', 'HEAD'], cloneDir)
    const branch = await git(['rev-parse', 'origin/main'], cloneDir)
    expect(head.trim()).not.toBe(branch.trim())

    const list = await imagesRoute.GET(
      new NextRequest(
        'http://localhost/api/fs/images?document=bentoboard%2Finbox%2Fimage-test.md',
        { headers: { cookie: 'bb_session=token' } }
      )
    )
    const listed = await list.json()
    const imagePath = 'bentoboard/inbox/image-test.assets/Screenshot-2026-12-22-at-08.34.38.png'
    expect(listed.images.map((image: { path: string }) => image.path)).toEqual([imagePath])

    const response = await rawRoute.GET(request(imagePath))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG)
  })
})

describe('a file that no commit of the workspace holds', () => {
  it('is served from the working copy of the workspace', async () => {
    await cloneFixture('raw-working-copy')
    repoDir = path.join(root, 'raw-working-copy-clone')

    // The app writes the file into the working copy before the commit that
    // holds it exists.
    const assetDir = path.join(repoDir, 'bentoboard', 'inbox', 'image-test.assets')
    await mkdir(assetDir, { recursive: true })
    await writeFile(path.join(assetDir, 'Screenshot-2026-12-22-at-08.34.38.png'), PNG)

    const response = await rawRoute.GET(
      request('bentoboard/inbox/image-test.assets/Screenshot-2026-12-22-at-08.34.38.png')
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG)
  })
})

describe('a file that is not a file of the repository', () => {
  it('is not served from the working copy of the workspace', async () => {
    await cloneFixture('raw-internal')
    repoDir = path.join(root, 'raw-internal-clone')

    // The internals of the clone are next to the files of the user.
    const response = await rawRoute.GET(request('.git/config'))
    expect(response.status).toBe(404)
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
