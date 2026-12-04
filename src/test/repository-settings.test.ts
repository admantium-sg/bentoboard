import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { authStore } from '../lib/auth/github'
import { AuthStore, type UserProfile } from '../lib/auth/session-store'
import { loadConfig } from '../lib/git/config'
import * as connectionRoute from '../app/api/github/connection/route'
import * as lastCommitRoute from '../app/api/git/last-commit/route'
import * as syncRoute from '../app/api/git/sync/route'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const APP_ORIGIN = 'https://bentoboard.example'
const TOKEN = 'ghp_repository_token'
const LOGIN = 'alice'

const profile: UserProfile = {
  id: '4242',
  login: LOGIN,
  name: 'Alice Example',
  avatarUrl: 'https://avatars.example/alice.png',
}

let stateDir: string
let repoDir: string
let savedEnv: Record<string, string | undefined>
let store: AuthStore

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

function request(
  pathname: string,
  cookie?: string,
  init?: ConstructorParameters<typeof NextRequest>[1]
): NextRequest {
  const headers = new Headers(init?.headers)
  if (cookie !== undefined) headers.set('cookie', cookie)
  return new NextRequest(`http://localhost${pathname}`, { ...init, headers })
}

beforeAll(async () => {
  savedEnv = {}
  for (const key of [
    'BENTOBOARD_APP_ORIGIN', 'BENTOBOARD_GITHUB_CLIENT_ID',
    'BENTOBOARD_GITHUB_CLIENT_SECRET', 'BENTOBOARD_STATE_DIR',
  ]) savedEnv[key] = process.env[key]

  stateDir = await mkdtemp(path.join(tmpdir(), 'bentoboard-settings-'))
  process.env.BENTOBOARD_APP_ORIGIN = APP_ORIGIN
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
  process.env.BENTOBOARD_STATE_DIR = stateDir

  store = authStore(loadConfig())

  // The checkout of the login, with one commit.
  repoDir = path.join(stateDir, 'users', LOGIN, 'repo')
  await mkdir(repoDir, { recursive: true })
  await git(['init', '--initial-branch=main'], repoDir)
  await git(['config', 'user.name', 'Fixture'], repoDir)
  await git(['config', 'user.email', 'fixture@example'], repoDir)
  await writeFile(path.join(repoDir, 'note.md'), 'note\n')
  await git(['add', '--', '.'], repoDir)
  await git(['commit', '-m', 'docs: the first note'], repoDir)
})

afterAll(async () => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  await rm(stateDir, { recursive: true, force: true })
})

beforeEach(async () => {
  await store.upsertUser(profile)
  await store.setGitHubToken(LOGIN, TOKEN)
  await store.saveConnection(LOGIN, {
    githubRepoId: 42,
    repoFullName: 'alice/site',
    defaultBranch: 'main',
    repoPath: repoDir,
    githubToken: TOKEN,
  })
})

describe('the last commit of the repository', () => {
  it('names the commit, its author and its time', async () => {
    const session = await store.createSession(LOGIN)
    const response = await lastCommitRoute.GET(request('/api/git/last-commit', `bb_session=${session}`))

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.commit.message).toBe('docs: the first note')
    expect(body.commit.author).toBe('Fixture')
    expect(typeof body.commit.sha).toBe('string')
    expect(new Date(body.commit.date).toString()).not.toBe('Invalid Date')
  })

  it('refuses a request without a session', async () => {
    const response = await lastCommitRoute.GET(request('/api/git/last-commit'))
    expect(response.status).toBe(401)
  })
})

describe('the repository of the signed-in user', () => {
  it('names the repository, the branch and the state', async () => {
    const session = await store.createSession(LOGIN)
    const response = await connectionRoute.GET(request('/api/github/connection', `bb_session=${session}`))

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.connected).toBe(true)
    expect(body.repository).toBe('alice/site')
    expect(body.branch).toBe('main')
  })
})

describe('the logout of the repository', () => {
  it('drops the connection, deletes the checkout and keeps the sign-in', async () => {
    const session = await store.createSession(LOGIN)

    const response = await connectionRoute.DELETE(
      request('/api/github/connection', `bb_session=${session}`, { method: 'DELETE' }),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ success: true })

    // The checkout is gone.
    await expect(readFile(path.join(repoDir, 'note.md'), 'utf8')).rejects.toThrow()

    // The connection is gone, the sign-in stays.
    const connection = await store.getConnection(LOGIN)
    expect(connection?.repoPath).toBe('')
    expect(connection?.githubToken).toBe(TOKEN)
  })

  it('refuses a request without a session', async () => {
    const response = await connectionRoute.DELETE(
      request('/api/github/connection', undefined, { method: 'DELETE' }),
    )
    expect(response.status).toBe(401)
  })
})

describe('the sync on demand', () => {
  it('returns the state of the repository', async () => {
    const session = await store.createSession(LOGIN)
    const response = await syncRoute.POST(
      request('/api/git/sync', `bb_session=${session}`, { method: 'POST' }),
    )

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.status.branch).toBe('main')
  })

  it('refuses a request without a session', async () => {
    const response = await syncRoute.POST(
      request('/api/git/sync', undefined, { method: 'POST' }),
    )
    expect(response.status).toBe(401)
  })
})
