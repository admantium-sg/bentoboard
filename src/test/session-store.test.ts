import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('server-only', () => ({}))

import { AuthStore, type ConnectionRecord, type UserProfile } from '../lib/auth/session-store'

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

const connection: ConnectionRecord = {
  githubRepoId: 42,
  repoFullName: 'team/example',
  defaultBranch: 'main',
  repoPath: '/state/users/alice/repo',
  githubToken: 'glpat-supersecret-1234567890',
  tokenExpiresAt: null,
  refreshToken: '',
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
    await store.saveConnection(alice.login, connection)

    const raw = await readFile(join(stateDir, '.bb-auth.json'), 'utf8')
    expect(raw).not.toContain(state)
    expect(raw).not.toContain(token)
    expect(raw).not.toContain(connection.githubToken)
  })

  it('writes the secret key and store file with mode 0600', async () => {
    await store.upsertUser(alice)
    await store.saveConnection(alice.login, connection)

    expect((await stat(join(stateDir, 'secret.key'))).mode & 0o777).toBe(0o600)
    expect((await stat(join(stateDir, '.bb-auth.json'))).mode & 0o777).toBe(0o600)
  })

  it('tightens an existing loose secret key to mode 0600', async () => {
    const keyPath = join(stateDir, 'secret.key')
    await writeFile(keyPath, randomBytes(32), { mode: 0o644 })
    await chmod(keyPath, 0o644)
    const fresh = new AuthStore(stateDir, () => now)

    await fresh.saveConnection(alice.login, connection)

    expect((await stat(keyPath)).mode & 0o777).toBe(0o600)
  })

  it('recovers from an empty key left by an interrupted first write', async () => {
    await writeFile(join(stateDir, 'secret.key'), '')
    const fresh = new AuthStore(stateDir, () => now)

    await fresh.saveConnection(alice.login, connection)

    expect((await readFile(join(stateDir, 'secret.key'))).length).toBe(32)
    await expect(fresh.getConnection(alice.login)).resolves.toEqual(connection)
  })

  it('keeps a refreshed GitHub token when connection details are saved', async () => {
    await store.saveConnection(alice.login, connection)

    await Promise.all([
      store.setGitHubToken(alice.login, 'glpat-refreshed'),
      store.saveConnectionDetails(alice.login, {
        ...connection,
        repoFullName: 'team/renamed',
        githubToken: connection.githubToken,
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
        first.saveConnection(alice.login, connection),
        second.saveConnection(alice.login, connection),
      ])).resolves.toEqual([undefined, undefined])
    } finally {
      await rm(freshDir, { recursive: true, force: true })
    }
  })

  it('ignores connection records written by the previous backend', async () => {
    await store.upsertUser(alice)
    const filePath = join(stateDir, '.bb-auth.json')
    const raw = JSON.parse(await readFile(filePath, 'utf8')) as Record<string, Record<string, unknown>>
    raw.connections[alice.login] = {
      gitlabProjectId: 7,
      projectPath: 'alice/site',
      defaultBranch: 'main',
      repoPath: '/old/repo',
      token: { ciphertext: 'x', iv: 'y', tag: 'z' },
    }
    await writeFile(filePath, JSON.stringify(raw))

    await expect(store.getConnection(alice.login)).resolves.toBeNull()
    await expect(store.userForGitHubId(alice.id)).resolves.toEqual(alice)
  })

  it('round-trips an encrypted connection', async () => {
    await store.upsertUser(alice)
    await store.saveConnection(alice.login, connection)

    await expect(store.getConnection(alice.login)).resolves.toEqual(connection)

    const reloaded = new AuthStore(stateDir, () => now)
    await expect(reloaded.getConnection(alice.login)).resolves.toEqual(connection)
  })
})
