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
import { isDoneContent, markDoneContent, markOpenContent } from '../lib/done-marker'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)

const TOKEN = 'glpat-task8-secret-token-654'
const NOTE = '# The note\n\nThe body of the note.\n'

let root: string
let activeRepoDir: string
let savedStateDir: string | undefined
let entriesRoute: typeof import('../app/api/leave-tracker/entries/route')
let scanRoute: typeof import('../app/api/leave-tracker/scan/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/** A clone of a repository with one note in it. */
async function cloneFixture(name: string, note: string = NOTE): Promise<{ repo: GitRepo; repoDir: string }> {
  const remoteDir = path.join(root, `${name}.git`)
  const seedDir = path.join(root, `${name}-seed`)
  const repoDir = path.join(root, `${name}-clone`)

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

  await cloneProject({
    dir: repoDir,
    remoteUrl: `file://${remoteDir}`,
    branch: 'main',
    token: TOKEN,
  })

  const repo: GitRepo = {
    dir: repoDir,
    env: makeGitEnv(TOKEN, 'oauth2', path.join(root, 'state')),
  }
  await runGit(repo, ['checkout', 'HEAD', '--', '.'])
  return { repo, repoDir }
}

function entriesRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/leave-tracker/entries', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-done-marker-'))
  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = path.join(root, 'state')

  entriesRoute = await import('../app/api/leave-tracker/entries/route')
  scanRoute = await import('../app/api/leave-tracker/scan/route')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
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
})

describe('the marker of a done file', () => {
  it('is the status field of the frontmatter', () => {
    expect(isDoneContent('---\nstatus: done\n---\n\n# The note\n')).toBe(true)
    expect(isDoneContent('---\nstatus: open\n---\n\n# The note\n')).toBe(false)
    expect(isDoneContent('# The note\n')).toBe(false)
    // A status of a nested field is not the marker.
    expect(isDoneContent('---\nnested:\n  status: done\n---\n\n# The note\n')).toBe(false)
  })

  it('is added above the body of a file without frontmatter', () => {
    const marked = markDoneContent('# The note\n\nThe body.\n')
    expect(marked).toBe('---\nstatus: done\n---\n\n# The note\n\nThe body.\n')
    expect(isDoneContent(marked)).toBe(true)
  })

  it('joins an existing frontmatter and keeps the other fields', () => {
    const marked = markDoneContent('---\nname: The note\n---\n\n# The note\n\nThe body.\n')
    expect(marked).toBe('---\nname: The note\nstatus: done\n---\n\n# The note\n\nThe body.\n')
    expect(isDoneContent(marked)).toBe(true)
  })

  it('replaces an old status', () => {
    const marked = markDoneContent('---\nname: The note\nstatus: open\n---\n\n# The note\n')
    expect(marked).toBe('---\nname: The note\nstatus: done\n---\n\n# The note\n')
  })

  it('is removed again, the other fields stay', () => {
    const opened = markOpenContent('---\nname: The note\nstatus: done\n---\n\n# The note\n')
    expect(opened).toBe('---\nname: The note\n---\n\n# The note\n')
    expect(isDoneContent(opened)).toBe(false)
  })

  it('keeps a status that is not the marker', () => {
    const draft = '---\nname: The note\nstatus: draft\n---\n\n# The note\n'
    expect(markOpenContent(draft)).toBe(draft)
    expect(isDoneContent(markOpenContent(draft))).toBe(false)
  })

  it('takes the whole frontmatter away when nothing is left in it', () => {
    const opened = markOpenContent('---\nstatus: done\n---\n\n# The note\n')
    expect(opened).toBe('\n# The note\n')
    expect(isDoneContent(opened)).toBe(false)
  })
})

describe('marking a file done', () => {
  it('writes the marker into the file and commits it', async () => {
    const { repo, repoDir } = await cloneFixture('mark-done')
    activeRepoDir = repoDir
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: activeRepoDir, githubToken: 'gh-token' })),
    })

    const response = await entriesRoute.POST(entriesRequest({ action: 'done', path: 'note.md' }))

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.done).toBe(true)

    // The file carries the marker.
    const content = await readFile(path.join(repoDir, 'note.md'), 'utf-8')
    expect(isDoneContent(content)).toBe(true)
    expect(content).toContain('The body of the note.')

    // The marker is committed.
    const committed = await runGit(repo, ['show', 'HEAD:note.md'])
    expect(isDoneContent(committed)).toBe(true)
  })

  it('removes the marker again', async () => {
    const { repoDir } = await cloneFixture('mark-open')
    activeRepoDir = repoDir
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: activeRepoDir, githubToken: 'gh-token' })),
    })

    await entriesRoute.POST(entriesRequest({ action: 'done', path: 'note.md' }))
    const response = await entriesRoute.POST(entriesRequest({ action: 'open', path: 'note.md' }))

    expect(response.status).toBe(200)
    const content = await readFile(path.join(repoDir, 'note.md'), 'utf-8')
    expect(isDoneContent(content)).toBe(false)
    expect(content).toContain('The body of the note.')
  })

  it('keeps the other frontmatter fields and the body', async () => {
    const { repoDir } = await cloneFixture('mark-done-fields', '---\nname: The note\n---\n\n# The note\n\nThe body.\n')
    activeRepoDir = repoDir
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: activeRepoDir, githubToken: 'gh-token' })),
    })

    await entriesRoute.POST(entriesRequest({ action: 'done', path: 'note.md' }))

    const content = await readFile(path.join(repoDir, 'note.md'), 'utf-8')
    expect(content).toContain('name: The note')
    expect(content).toContain('status: done')
    expect(content).toContain('The body.')
  })

  it('names a file that is not in the repository', async () => {
    const { repoDir } = await cloneFixture('mark-done-missing')
    activeRepoDir = repoDir
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: activeRepoDir, githubToken: 'gh-token' })),
    })

    const response = await entriesRoute.POST(entriesRequest({ action: 'done', path: 'other.md' }))

    expect(response.status).toBe(404)
    const body = await response.json()
    expect(body.error).toContain('File not found in the repository')
  })

  it('reports the reason of a failure and changes nothing', async () => {
    const { repoDir } = await cloneFixture('mark-done-refused')
    activeRepoDir = repoDir
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: activeRepoDir, githubToken: 'gh-token' })),
    })

    // A file that is not markdown cannot carry a marker.
    await writeFile(path.join(repoDir, 'note.txt'), 'text\n')
    const response = await entriesRoute.POST(entriesRequest({ action: 'done', path: 'note.txt' }))

    expect(response.status).toBe(400)
    const body = await response.json()
    expect(body.error).toBe('Only a markdown file can be marked done')
    expect(await readFile(path.join(repoDir, 'note.txt'), 'utf-8')).toBe('text\n')
  })
})

describe('the scan of the workspace', () => {
  it('takes the state of a file from its marker', async () => {
    const { repo, repoDir } = await cloneFixture('scan-marker')
    activeRepoDir = repoDir
    setWorkspaceLookup({
      userForToken: vi.fn(async () => ({ login: 'alice' })),
      getConnection: vi.fn(async () => ({ repoPath: activeRepoDir, githubToken: 'gh-token' })),
    })

    await entriesRoute.POST(entriesRequest({ action: 'done', path: 'note.md' }))

    const response = await scanRoute.POST(
      new NextRequest('http://localhost/api/leave-tracker/scan', {
        method: 'POST',
        headers: { cookie: 'bb_session=token' },
      })
    )
    const body = await response.json()
    const entry = body.entries.find((item: { path: string }) => item.path === 'note.md')
    expect(entry.status).toBe('done')
    expect(await runGit(repo, ['show', 'HEAD:note.md'])).toContain('status: done')
  })
})
