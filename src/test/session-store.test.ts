import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('server-only', () => ({}))

import { AuthStore, type ConnectionRecord, type UserProfile } from '../lib/auth/session-store'
import { repoPathFor } from '../lib/git/state'

const alice: UserProfile = {
  id: 'github-1',
  login: 'alice',
  name: 'Alice Example',
  avatarUrl: 'https://example.test/alice.png',
}

const bob: UserProfile = {
  id: 'github-2',
  login: 'bob',
  name: 'Bob Example',
  avatarUrl: 'https://example.test/bob.png',
}

function connection(stateDir: string, login = 'alice'): ConnectionRecord {
  return {
    githubRepoId: 42,
    repoFullName: 'team/example',
    defaultBranch: 'main',
    repoPath: repoPathFor(stateDir, login),
    githubToken: 'glpat-supersecret-1234567890',
    tokenExpiresAt: null,
    refreshToken: '',
  }
}

describe('AuthStore', () => {
  let stateDir: string
  let now: Date
  let store: AuthStore

  beforeEach(async () => {
    stateDir = await mkdtemp(join(tmpdir(), 'bentoboard-auth-'))
    now = new Date('2026-01-01T00:00:00.000Z')
    store = new AuthStore(stateDir, () => now)
  })

  afterEach(async () => {
    await rm(stateDir, { recursive: true, force: true })
  })

  it('keeps both users when two upserts run in parallel', async () => {
    await Promise.all([store.upsertUser(alice), store.upsertUser(bob)])

    await expect(store.userForGitHubId(alice.id)).resolves.toEqual(alice)
    await expect(store.userForGitHubId(bob.id)).resolves.toEqual(bob)

    const raw = await readFile(join(stateDir, '.bb-auth.json'), 'utf8')
    expect(raw).toContain('alice')
    expect(raw).toContain('bob')
  })

  it('refuses to reuse a login with a different GitHub id', async () => {
    await store.upsertUser(alice)

    await expect(store.upsertUser({ ...alice, id: 'github-999' })).rejects.toThrow()
    await expect(store.userForGitHubId('github-999')).resolves.toBeNull()
  })

  it('refuses to attach an existing GitHub id to a different login', async () => {
    await store.upsertUser(alice)

    await expect(store.upsertUser({ ...alice, login: bob.login })).rejects.toThrow()
    await expect(store.userForGitHubId(alice.id)).resolves.toEqual(alice)
  })

  it('consumes an OAuth state only once', async () => {
    const state = await store.createState()

    await expect(store.consumeState(state)).resolves.toBe(true)
    await expect(store.consumeState(state)).resolves.toBe(false)
  })

  it('rejects an expired OAuth state', async () => {
    const state = await store.createState()
    now = new Date('2026-01-01T00:10:00.001Z')

    await expect(store.consumeState(state)).resolves.toBe(false)
  })

  it('finds the user for a raw session token', async () => {
    await store.upsertUser(alice)
    const token = await store.createSession(alice.login)

    await expect(store.userForToken(token)).resolves.toEqual(alice)
  })

  it('forgets a session after deletion', async () => {
    await store.upsertUser(alice)
    const token = await store.createSession(alice.login)
    await store.deleteSession(token)

    await expect(store.userForToken(token)).resolves.toBeNull()
  })

  it('expires a session after seven days', async () => {
    await store.upsertUser(alice)
    const token = await store.createSession(alice.login)
    now = new Date('2026-01-08T00:00:00.001Z')

    await expect(store.userForToken(token)).resolves.toBeNull()
  })

  it('does not persist raw session, state or GitHub tokens', async () => {
    await store.upsertUser(alice)
    const state = await store.createState()
    const token = await store.createSession(alice.login)
    await store.saveConnection(alice.login, connection(stateDir))

    const raw = await readFile(join(stateDir, '.bb-auth.json'), 'utf8')
    expect(raw).not.toContain(state)
    expect(raw).not.toContain(token)
    expect(raw).not.toContain(connection(stateDir).githubToken)

    const userStore = await readFile(
      join(stateDir, 'users', 'alice', 'auth.json'),
      'utf8'
    )
    expect(userStore).not.toContain(connection(stateDir).githubToken)
  })

  it('writes the store and the key of a login with mode 0600', async () => {
    await store.upsertUser(alice)
    await store.saveConnection(alice.login, connection(stateDir))

    const dir = join(stateDir, 'users', 'alice')
    expect((await stat(join(dir, 'secret.key'))).mode & 0o777).toBe(0o600)
    expect((await stat(join(dir, 'auth.json'))).mode & 0o777).toBe(0o600)
    expect((await stat(join(stateDir, '.bb-auth.json'))).mode & 0o777).toBe(0o600)
  })

  it('creates the directory of a login with mode 0700', async () => {
    await store.upsertUser(alice)
    await store.saveConnection(alice.login, connection(stateDir))

    expect((await stat(join(stateDir, 'users', 'alice'))).mode & 0o777).toBe(0o700)
    expect((await stat(join(stateDir, 'users'))).mode & 0o777).toBe(0o700)
  })

  it('tightens an existing loose secret key to mode 0600', async () => {
    const keyPath = join(stateDir, 'users', 'alice', 'secret.key')
    await store.saveConnection(alice.login, connection(stateDir))
    await chmod(keyPath, 0o644)

    const fresh = new AuthStore(stateDir, () => now)
    await fresh.setGitHubToken(alice.login, 'glpat-refreshed')

    expect((await stat(keyPath)).mode & 0o777).toBe(0o600)
  })

  it('recovers from an empty key left by an interrupted first write', async () => {
    const keyPath = join(stateDir, 'users', 'alice', 'secret.key')
    await store.saveConnection(alice.login, connection(stateDir))
    await writeFile(keyPath, '')
    const fresh = new AuthStore(stateDir, () => now)

    await fresh.setGitHubToken(alice.login, 'glpat-refreshed')

    expect((await readFile(keyPath)).length).toBe(32)
    await expect(fresh.getConnection(alice.login)).resolves.toMatchObject({
      githubToken: 'glpat-refreshed',
    })
  })

  it('keeps a refreshed GitHub token when connection details are saved', async () => {
    await store.saveConnection(alice.login, connection(stateDir))

    await Promise.all([
      store.setGitHubToken(alice.login, 'glpat-refreshed'),
      store.saveConnectionDetails(alice.login, {
        ...connection(stateDir),
        repoFullName: 'team/renamed',
        githubToken: connection(stateDir).githubToken,
      }),
    ])

    await expect(store.getConnection(alice.login)).resolves.toMatchObject({
      repoFullName: 'team/renamed',
      githubToken: 'glpat-refreshed',
    })
  })

  it('never exposes a partially written secret key to a second store', async () => {
    const freshDir = await mkdtemp(join(tmpdir(), 'bentoboard-key-'))
    const first = new AuthStore(freshDir, () => now)
    const second = new AuthStore(freshDir, () => now)

    try {
      await expect(Promise.all([
        first.saveConnection(alice.login, connection(freshDir)),
        second.saveConnection(alice.login, connection(freshDir)),
      ])).resolves.toEqual([undefined, undefined])
      await expect(first.getConnection(alice.login)).resolves.toMatchObject({
        githubToken: connection(freshDir).githubToken,
      })
    } finally {
      await rm(freshDir, { recursive: true, force: true })
    }
  })

  it('ignores connection records written by the previous backend', async () => {
    await store.upsertUser(alice)
    const filePath = join(stateDir, '.bb-auth.json')
    const raw = JSON.parse(await readFile(filePath, 'utf8')) as Record<string, unknown>
    raw.connections = {
      [alice.login]: {
        gitlabProjectId: 7,
        projectPath: 'alice/site',
        defaultBranch: 'main',
        repoPath: '/old/repo',
        token: { ciphertext: 'x', iv: 'y', tag: 'z' },
      },
    }
    await writeFile(filePath, JSON.stringify(raw))

    const fresh = new AuthStore(stateDir, () => now)
    await expect(fresh.getConnection(alice.login)).resolves.toBeNull()
    await expect(fresh.userForGitHubId(alice.id)).resolves.toEqual(alice)
  })

  it('round-trips an encrypted connection', async () => {
    await store.upsertUser(alice)
    await store.saveConnection(alice.login, connection(stateDir))

    await expect(store.getConnection(alice.login)).resolves.toEqual(connection(stateDir))

    const reloaded = new AuthStore(stateDir, () => now)
    await expect(reloaded.getConnection(alice.login)).resolves.toEqual(connection(stateDir))
  })
})

describe('the boundary between two logins', () => {
  let stateDir: string
  let store: AuthStore

  beforeEach(async () => {
    stateDir = await mkdtemp(join(tmpdir(), 'bentoboard-boundary-'))
    store = new AuthStore(stateDir)
  })

  afterEach(async () => {
    await rm(stateDir, { recursive: true, force: true })
  })

  it('keeps the token of a login in the files of that login alone', async () => {
    await store.saveConnection('alice', connection(stateDir, 'alice'))
    await store.saveConnection('bob', connection(stateDir, 'bob'))

    const aliceStore = await readFile(join(stateDir, 'users', 'alice', 'auth.json'), 'utf8')
    const bobStore = await readFile(join(stateDir, 'users', 'bob', 'auth.json'), 'utf8')

    expect(aliceStore).not.toContain(connection(stateDir, 'alice').githubToken)
    expect(bobStore).not.toContain(connection(stateDir, 'bob').githubToken)
    expect(aliceStore).not.toBe(bobStore)
  })

  it('gives every login a key of its own', async () => {
    await store.saveConnection('alice', connection(stateDir, 'alice'))
    await store.saveConnection('bob', connection(stateDir, 'bob'))

    const aliceKey = await readFile(join(stateDir, 'users', 'alice', 'secret.key'))
    const bobKey = await readFile(join(stateDir, 'users', 'bob', 'secret.key'))

    expect(aliceKey.length).toBe(32)
    expect(bobKey.length).toBe(32)
    expect(aliceKey.equals(bobKey)).toBe(false)
  })

  it('gives two logins the same repository two different checkouts', async () => {
    await store.saveConnection('alice', connection(stateDir, 'alice'))
    await store.saveConnection('bob', connection(stateDir, 'bob'))

    const alice = await store.getConnection('alice')
    const bob = await store.getConnection('bob')

    expect(alice?.repoFullName).toBe(bob?.repoFullName)
    expect(alice?.repoPath).not.toBe(bob?.repoPath)
    expect(alice?.repoPath).toBe(join(stateDir, 'users', 'alice', 'repo'))
    expect(bob?.repoPath).toBe(join(stateDir, 'users', 'bob', 'repo'))
  })

  it('forgets the credentials of a login without touching the other one', async () => {
    await store.saveConnection('alice', connection(stateDir, 'alice'))
    await store.saveConnection('bob', connection(stateDir, 'bob'))

    await store.deleteAuthData('alice')

    await expect(store.getConnection('alice')).resolves.toBeNull()
    await expect(store.getConnection('bob')).resolves.toMatchObject({
      githubToken: connection(stateDir, 'bob').githubToken,
    })
  })

  it('refuses a login with a path segment in it', async () => {
    await expect(store.saveConnection('../escape', connection(stateDir))).rejects.toThrow()
    await expect(store.getConnection('../escape')).resolves.toBeNull()
  })
})
