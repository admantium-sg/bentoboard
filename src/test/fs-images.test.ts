import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { cloneProject, makeGitEnv, runGit, type GitRepo } from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-task8-secret-token-654'
const NOTE = '# The note\n\nThe body of the note.\n'
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
).toString('base64')

let root: string
let repoDir: string
let imagesRoute: typeof import('../app/api/fs/images/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/** A clone of a repository with one note in it. */
async function cloneFixture(name: string, note: string = NOTE): Promise<void> {
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  const cloneDir = path.join(root, `${name}-clone`)

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)
  await writeFile(path.join(seedDir, 'note.md'), note)
  await git(['add', '--', 'note.md'], seedDir)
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

function request(method: string, body: unknown, url = 'http://localhost/api/fs/images'): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-images-'))
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')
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

describe('the images of a document', () => {
  it('are stored in the folder next to the document and committed', async () => {
    await cloneFixture('image-upload')

    const response = await imagesRoute.POST(request('POST', { document: 'note.md', name: 'photo.png', content: PNG }))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.path).toBe('note.assets/photo.png')
    expect(body.link).toBe('note.assets/photo.png')

    // The file is in the repository.
    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    expect(await readFile(path.join(repoDir, 'note.assets', 'photo.png'))).toEqual(Buffer.from(PNG, 'base64'))
    expect(await runGit(repo, ['ls-tree', '-r', '--name-only', 'HEAD'])).toContain('note.assets/photo.png')

    // The list holds the image.
    const list = await imagesRoute.GET(
      new NextRequest('http://localhost/api/fs/images?document=note.md', {
        headers: { cookie: 'bb_session=token' },
      })
    )
    const listed = await list.json()
    expect(listed.images.map((image: { path: string }) => image.path)).toEqual(['note.assets/photo.png'])
  })

  it('are read from HEAD, not from the working copy', async () => {
    await cloneFixture('image-head')

    // The image is in the working copy, but it was never committed.
    await mkdir(path.join(repoDir, 'note.assets'), { recursive: true })
    await writeFile(path.join(repoDir, 'note.assets', 'ghost.png'), Buffer.from(PNG, 'base64'))

    const list = await imagesRoute.GET(
      new NextRequest('http://localhost/api/fs/images?document=note.md', {
        headers: { cookie: 'bb_session=token' },
      })
    )
    const listed = await list.json()
    expect(listed.images).toEqual([])
  })

  it('refuse a file that is not an image and write nothing', async () => {
    await cloneFixture('image-refused')

    const response = await imagesRoute.POST(
      request('POST', { document: 'note.md', name: 'movie.gif', content: PNG })
    )
    expect(response.status).toBe(400)
    const body = await response.json()
    expect(body.error).toContain('Only PNG and JPEG images are supported')
    await expect(readFile(path.join(repoDir, 'note.assets', 'movie.gif'))).rejects.toThrow()
  })

  it('keeps the image when the document changed since it was read', async () => {
    await cloneFixture('image-conflict', '# The note\n\n![A photo](note.assets/photo.png)\n')

    const upload = await imagesRoute.POST(
      request('POST', { document: 'note.md', name: 'photo.png', content: PNG })
    )
    expect(upload.status).toBe(200)

    const response = await imagesRoute.DELETE(
      request('DELETE', {
        document: 'note.md',
        image: 'note.assets/photo.png',
        content: '# The note\n\n![A photo](note.assets/photo.png)\n',
        expectedHash: 'a-hash-of-an-older-version',
      })
    )
    expect(response.status).toBe(409)
    const body = await response.json()
    expect(body.message).toBe('File has been modified since you started editing')

    // Nothing was deleted.
    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    expect(await runGit(repo, ['ls-tree', '-r', '--name-only', 'HEAD'])).toContain('note.assets/photo.png')
  })

  it('go away with every reference to them when they are deleted', async () => {
    await cloneFixture('image-delete', '# The note\n\n![A photo](note.assets/photo.png)\n\nThe body.\n')

    const upload = await imagesRoute.POST(
      request('POST', { document: 'note.md', name: 'photo.png', content: PNG })
    )
    expect(upload.status).toBe(200)

    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    const hash = await runGit(repo, ['show', 'HEAD:note.md'])

    const response = await imagesRoute.DELETE(
      request('DELETE', {
        document: 'note.md',
        image: 'note.assets/photo.png',
        content: '# The note\n\n![A photo](note.assets/photo.png)\n\nThe body.\n',
        expectedHash: (await import('../lib/security')).sha256(hash),
      })
    )
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.content).not.toContain('note.assets/photo.png')
    expect(body.content).toContain('The body.')

    // The file is gone, the document is saved.
    await expect(readFile(path.join(repoDir, 'note.assets', 'photo.png'))).rejects.toThrow()
    expect(await runGit(repo, ['show', 'HEAD:note.md'])).not.toContain('note.assets/photo.png')
  })
})

describe('the upload of an image with the document it goes into', () => {
  it('writes the anchor of the picture into the document in the same commit', async () => {
    await cloneFixture('image-write')

    const response = await imagesRoute.POST(
      request('POST', {
        document: 'note.md',
        name: 'photo.png',
        content: PNG,
        write: { before: '# The note\n\n', after: '\nThe body of the note.\n', alt: 'A photo' },
      })
    )
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.content).toBe('# The note\n\n![A photo](note.assets/photo.png)\nThe body of the note.\n')
    expect(body.hash).toBe((await import('../lib/security')).sha256(body.content))

    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    // The document and the picture sit in one commit.
    const files = (await runGit(repo, ['show', '--name-only', '--format=%H', 'HEAD'])).split('\n')
    expect(files.filter((file) => file.endsWith('.png') || file === 'note.md').sort()).toEqual([
      'note.assets/photo.png',
      'note.md',
    ])
    expect(await runGit(repo, ['show', 'HEAD:note.md'])).toContain('![A photo](note.assets/photo.png)')
    expect(await runGit(repo, ['ls-tree', '-r', '--name-only', 'HEAD'])).toContain('note.assets/photo.png')
  })

  it('writes nothing when the document changed since it was read', async () => {
    await cloneFixture('image-write-conflict')

    const response = await imagesRoute.POST(
      request('POST', {
        document: 'note.md',
        name: 'photo.png',
        content: PNG,
        write: { before: '# The note\n\n', after: '', alt: 'A photo', expectedHash: 'the-hash-of-an-older-version' },
      })
    )
    expect(response.status).toBe(409)
    const body = await response.json()
    expect(body.message).toBe('File has been modified since you started editing')

    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    // Neither the document nor the picture was written.
    expect(await runGit(repo, ['show', 'HEAD:note.md'])).toBe(NOTE)
    expect(await runGit(repo, ['ls-tree', '-r', '--name-only', 'HEAD'])).not.toContain('note.assets/photo.png')
    await expect(readFile(path.join(repoDir, 'note.assets', 'photo.png'))).rejects.toThrow()
  })

  it('refuses a write that is not a write', async () => {
    await cloneFixture('image-write-broken')

    const response = await imagesRoute.POST(
      request('POST', { document: 'note.md', name: 'photo.png', content: PNG, write: { before: 42 } })
    )
    expect(response.status).toBe(400)
    expect((await response.json()).error).toContain('write must carry before, after and alt')
  })

  it('refuses a document that is bigger than a document may be', async () => {
    await cloneFixture('image-write-large')

    const response = await imagesRoute.POST(
      request('POST', {
        document: 'note.md',
        name: 'photo.png',
        content: PNG,
        write: { before: '# The note\n\n', after: 'x'.repeat(5 * 1024 * 1024 + 1), alt: 'A photo' },
      })
    )
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('Content too large')

    // Neither the document nor the picture was written.
    const repo: GitRepo = { dir: repoDir, env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')) }
    expect(await runGit(repo, ['show', 'HEAD:note.md'])).toBe(NOTE)
    await expect(readFile(path.join(repoDir, 'note.assets', 'photo.png'))).rejects.toThrow()
  })
})
