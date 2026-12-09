import 'server-only'

import { createHash, randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { isSafeSegment } from '../path-guard'
import { repoPathFor } from '../git/state'
import { decryptToken, encryptToken, type TokenEnvelope } from './secret'
import {
  UserStore,
  parseEnvelope,
  type UserAuth,
  type UserConnection,
  type UserToken,
} from './user-store'

export interface UserProfile {
  id: string
  login: string
  name: string
  avatarUrl: string
}

export interface ConnectionRecord {
  githubRepoId: number
  repoFullName: string
  defaultBranch: string
  repoPath: string
  githubToken: string
  /** ISO date when the GitHub token runs out, empty when it does not expire. */
  tokenExpiresAt?: string | null
  /** The refresh token of GitHub, empty when GitHub issued none. */
  refreshToken?: string
}

/** What a new token brings with it. */
export interface TokenUpdate {
  /** ISO date when the token runs out. `null` clears the known expiry. */
  expiresAt?: string | null
  /** The refresh token. `null` or an empty string clears it. */
  refreshToken?: string | null
  /** The id of the sign-in this token belongs to. `null` keeps the current one. */
  id?: string | null
}

interface StoredSession {
  login: string
  expiresAt: string
  /** The id of the sign-in the session belongs to. */
  tokenId?: string
}

/** The state of a session, for the cleanup of the local auth data. */
export interface SessionState {
  /** The login the session belongs to. */
  login: string
  /** The session ran out. */
  expired: boolean
  /** A newer sign-in replaced the one the session belongs to. */
  superseded: boolean
}

interface StoredState {
  expiresAt: string
}

/** The state of a stored sign-in state. */
export type OAuthStateStatus = 'unknown' | 'expired' | 'live'

/**
 * The store of the app.
 *
 * It holds the index of the logins, the sessions and the sign-in states — nothing
 * that belongs to a single login alone. The credentials of a login live in the store
 * of that login: `<stateDir>/users/<login>/auth.json`, with the key that decrypts the
 * token right next to it.
 */
interface StoredAuth {
  users: Record<string, UserProfile>
  sessions: Record<string, StoredSession>
  states: Record<string, StoredState>
}

const STORE_FILE = '.bb-auth.json'
const LEGACY_KEY_FILE = 'secret.key'
const SESSION_TTL_MS = 8 * 60 * 60 * 1000
const STATE_TTL_MS = 10 * 60 * 1000
const KEY_BYTES = 32
const FILE_MODE = 0o600
const DIR_MODE = 0o700

/** The migration of the older store runs once per state directory. */
const migrations = new Map<string, Promise<void>>()

function emptyAuth(): StoredAuth {
  return { users: {}, sessions: {}, states: {} }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorCode(error: unknown): string | undefined {
  return isRecord(error) && typeof error.code === 'string' ? error.code : undefined
}

function parseProfile(value: unknown): UserProfile | null {
  if (!isRecord(value)) return null
  const { id, login, name, avatarUrl } = value
  if (
    typeof id !== 'string' ||
    typeof login !== 'string' ||
    typeof name !== 'string' ||
    typeof avatarUrl !== 'string'
  ) {
    return null
  }
  return { id, login, name, avatarUrl }
}

function parseSession(value: unknown): StoredSession | null {
  if (!isRecord(value)) return null
  const { login, expiresAt, tokenId } = value
  if (
    typeof login !== 'string' ||
    typeof expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(expiresAt))
  ) {
    return null
  }
  const session: StoredSession = { login, expiresAt }
  if (typeof tokenId === 'string' && tokenId !== '') session.tokenId = tokenId
  return session
}

function parseStateEntry(value: unknown): StoredState | null {
  if (!isRecord(value)) return null
  const { expiresAt } = value
  if (typeof expiresAt !== 'string' || !Number.isFinite(Date.parse(expiresAt))) {
    return null
  }
  return { expiresAt }
}

function parseMap<T>(
  value: unknown,
  parse: (item: unknown) => T | null
): Record<string, T> {
  if (!isRecord(value)) throw new Error('Invalid auth store')
  const result: Record<string, T> = {}
  for (const [key, item] of Object.entries(value)) {
    const parsed = parse(item)
    if (parsed === null) throw new Error('Invalid auth store')
    result[key] = parsed
  }
  return result
}

function parseAuth(raw: string): StoredAuth {
  const parsed: unknown = JSON.parse(raw)
  if (!isRecord(parsed)) throw new Error('Invalid auth store')

  return {
    users: parseMap(parsed.users, parseProfile),
    sessions: parseMap(parsed.sessions, parseSession),
    states: parseMap(parsed.states, parseStateEntry),
  }
}

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex')
}

function randomToken(): string {
  return randomBytes(KEY_BYTES).toString('base64url')
}

/** The id of a sign-in: a new sign-in gets a new one, a refresh keeps it. */
export function newSignInId(): string {
  return randomBytes(16).toString('hex')
}

/** The layout of the store before it was moved into the directories of the logins. */
interface LegacyAuth {
  connections: Record<string, LegacyConnection>
  tokens: Record<string, LegacyToken>
}

interface LegacyConnection {
  githubRepoId: number
  repoFullName: string
  defaultBranch: string
  /** The token used to live in the connection record. */
  token?: TokenEnvelope
}

interface LegacyToken {
  access: TokenEnvelope
  refresh?: TokenEnvelope
  expiresAt?: string
  id?: string
}

function parseLegacyConnections(value: unknown): Record<string, LegacyConnection> {
  if (!isRecord(value)) return {}
  const result: Record<string, LegacyConnection> = {}
  for (const [login, item] of Object.entries(value)) {
    if (!isRecord(item)) continue
    const { githubRepoId, repoFullName, defaultBranch } = item
    if (
      typeof githubRepoId !== 'number' ||
      !Number.isFinite(githubRepoId) ||
      typeof repoFullName !== 'string' ||
      typeof defaultBranch !== 'string'
    ) {
      continue
    }
    const connection: LegacyConnection = { githubRepoId, repoFullName, defaultBranch }
    const envelope = parseEnvelope(item.token)
    if (envelope !== null) connection.token = envelope
    result[login] = connection
  }
  return result
}

function parseLegacyTokens(value: unknown): Record<string, LegacyToken> {
  if (!isRecord(value)) return {}
  const result: Record<string, LegacyToken> = {}
  for (const [login, item] of Object.entries(value)) {
    if (!isRecord(item)) continue
    const access = parseEnvelope(item.access) ?? parseEnvelope(item)
    if (access === null) continue
    const token: LegacyToken = { access }
    const refresh = parseEnvelope(item.refresh)
    if (refresh !== null) token.refresh = refresh
    if (typeof item.expiresAt === 'string' && item.expiresAt !== '') {
      token.expiresAt = item.expiresAt
    }
    if (typeof item.id === 'string' && item.id !== '') token.id = item.id
    result[login] = token
  }
  return result
}

function legacyAuth(parsed: Record<string, unknown>): LegacyAuth | null {
  if (parsed.connections === undefined && parsed.tokens === undefined) return null
  const connections = parseLegacyConnections(parsed.connections)
  const tokens = parseLegacyTokens(parsed.tokens)

  // The token used to live in the connection record. It moves into its own field, so a
  // repository can be disconnected without losing the sign-in.
  for (const [login, connection] of Object.entries(connections)) {
    if (connection.token === undefined) continue
    if (tokens[login] === undefined) tokens[login] = { access: connection.token }
    delete connection.token
  }

  return { connections, tokens }
}

export class AuthStore {
  private readonly storePath: string
  private readonly ready: Promise<void>
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly stateDir: string,
    private readonly now: () => Date = () => new Date()
  ) {
    this.storePath = path.join(stateDir, STORE_FILE)
    this.ready = this.prepare()
  }

  /**
   * The state directory exists, only the owner of the host reads it, and the store of
   * an older version is moved into the directories of the logins.
   */
  private async prepare(): Promise<void> {
    await mkdir(this.stateDir, { recursive: true, mode: DIR_MODE })
    await chmod(this.stateDir, DIR_MODE).catch(() => {})
    const users = path.join(this.stateDir, 'users')
    await mkdir(users, { recursive: true, mode: DIR_MODE })
    await chmod(users, DIR_MODE).catch(() => {})
    await this.migrateLegacy()
  }

  /** The store of one login. */
  private userStore(login: string): UserStore | null {
    if (!isSafeSegment(login)) return null
    return UserStore.for(this.stateDir, login)
  }

  upsertUser(profile: UserProfile): Promise<void> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const existing = auth.users[profile.login]
      if (existing !== undefined && existing.id !== profile.id) {
        throw new Error(`GitHub id ${existing.id} already owns login ${profile.login}`)
      }
      const owner = Object.values(auth.users).find((user) =>
        user.id === profile.id && user.login !== profile.login
      )
      if (owner !== undefined) {
        throw new Error(`GitHub id ${profile.id} already owns login ${owner.login}`)
      }
      auth.users[profile.login] = profile
      await this.writeAuth(auth)
    })
  }

  userForGitHubId(id: string): Promise<UserProfile | null> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      return Object.values(auth.users).find((user) => user.id === id) ?? null
    })
  }

  createState(): Promise<string> {
    return this.serialize(async () => {
      const raw = randomToken()
      const auth = await this.readAuth()
      auth.states[hashToken(raw)] = {
        expiresAt: new Date(this.now().getTime() + STATE_TTL_MS).toISOString(),
      }
      await this.writeAuth(auth)
      return raw
    })
  }

  consumeState(raw: string): Promise<boolean> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const key = hashToken(raw)
      const state = auth.states[key]
      if (state === undefined) return false

      delete auth.states[key]
      await this.writeAuth(auth)
      return Date.parse(state.expiresAt) > this.now().getTime()
    })
  }

  /**
   * The state of a stored sign-in state.
   *
   * `live` means a sign-in is in flight: the callback of that sign-in still
   * belongs to it. `expired` and `unknown` mean that the attempt was abandoned —
   * the cookie outlived the sign-in, or the state was never stored.
   */
  stateStatus(raw: string): Promise<OAuthStateStatus> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const state = auth.states[hashToken(raw)]
      if (state === undefined) return 'unknown'
      return Date.parse(state.expiresAt) > this.now().getTime() ? 'live' : 'expired'
    })
  }

  /** Forget a sign-in state: the attempt behind it is given up. */
  deleteState(raw: string): Promise<void> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const key = hashToken(raw)
      if (!(key in auth.states)) return

      delete auth.states[key]
      await this.writeAuth(auth)
    })
  }

  createSession(login: string, tokenId?: string): Promise<string> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const raw = randomToken()
      const id = tokenId ?? (await this.currentTokenId(login))

      if (id !== undefined) {
        // A new sign-in ends the sessions of the earlier ones.
        for (const [key, session] of Object.entries(auth.sessions)) {
          if (session.login !== login) continue
          delete auth.sessions[key]
        }
      }

      const session: StoredSession = {
        login,
        expiresAt: new Date(this.now().getTime() + SESSION_TTL_MS).toISOString(),
      }
      if (id !== undefined) session.tokenId = id
      auth.sessions[hashToken(raw)] = session
      await this.writeAuth(auth)
      return raw
    })
  }

  userForToken(raw: string): Promise<UserProfile | null> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const session = auth.sessions[hashToken(raw)]
      if (session === undefined) return null
      if (Date.parse(session.expiresAt) <= this.now().getTime()) {
        delete auth.sessions[hashToken(raw)]
        await this.writeAuth(auth)
        return null
      }

      if (session.tokenId !== undefined) {
        const current = await this.currentTokenId(session.login)
        // A newer sign-in replaced the one this session belongs to.
        if (current !== undefined && current !== session.tokenId) {
          delete auth.sessions[hashToken(raw)]
          await this.writeAuth(auth)
          return null
        }
      }

      return auth.users[session.login] ?? null
    })
  }

  /**
   * The state of a session.
   *
   * A session that ran out belongs to a login whose local auth data is cleaned up.
   * A session that a newer sign-in replaced does not: the credentials of the active
   * sign-in stay untouched, only the stale cookie is worthless.
   */
  sessionState(raw: string): Promise<SessionState | null> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const session = auth.sessions[hashToken(raw)]
      if (session === undefined) return null

      const expired = Date.parse(session.expiresAt) <= this.now().getTime()
      let superseded = false
      if (session.tokenId !== undefined) {
        const current = await this.currentTokenId(session.login)
        if (current !== undefined && current !== session.tokenId) superseded = true
      }

      return { login: session.login, expired, superseded }
    })
  }

  deleteSession(raw: string): Promise<void> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const key = hashToken(raw)
      if (!(key in auth.sessions)) return

      delete auth.sessions[key]
      await this.writeAuth(auth)
    })
  }

  /** Every session of a login is gone: the logout works everywhere. */
  deleteSessionsOfLogin(login: string): Promise<void> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      let changed = false
      for (const [key, session] of Object.entries(auth.sessions)) {
        if (session.login !== login) continue
        delete auth.sessions[key]
        changed = true
      }
      if (!changed) return
      await this.writeAuth(auth)
    })
  }

  /**
   * All the local auth data of a login is gone: the sessions, the token and the
   * connection record. The clone is workspace data and stays.
   */
  deleteAuthData(login: string): Promise<void> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      let changed = false

      for (const [key, session] of Object.entries(auth.sessions)) {
        if (session.login !== login) continue
        delete auth.sessions[key]
        changed = true
      }

      await this.userStore(login)?.remove()
      if (changed) await this.writeAuth(auth)
    })
  }

  saveConnection(login: string, connection: ConnectionRecord): Promise<void> {
    return this.serialize(async () => {
      const store = this.userStore(login)
      if (store === null) throw new Error(`Invalid login: ${login}`)
      const key = await store.key()
      const current = await store.read()
      const token: UserToken = { access: encryptToken(connection.githubToken, key) }
      // The id of the sign-in belongs to the token, a new repository does not change it.
      const id = current?.token?.id
      if (id !== undefined) token.id = id
      const expiresAt = connection.tokenExpiresAt
      if (typeof expiresAt === 'string' && expiresAt !== '') token.expiresAt = expiresAt
      const refreshToken = connection.refreshToken
      if (typeof refreshToken === 'string' && refreshToken !== '') {
        token.refresh = encryptToken(refreshToken, key)
      }
      const details: UserConnection = {
        githubRepoId: connection.githubRepoId,
        repoFullName: connection.repoFullName,
        defaultBranch: connection.defaultBranch,
      }
      await store.write({ connection: details, token })
    })
  }

  /**
   * The GitHub token of a login, kept apart from the connection: a repository can be
   * disconnected without losing the sign-in.
   *
   * The lifetime and the refresh token of the token are kept with it, so a session
   * that outlives the token can refresh it instead of failing.
   */
  setGitHubToken(login: string, token: string, update: TokenUpdate = {}): Promise<void> {
    return this.serialize(async () => {
      const store = this.userStore(login)
      if (store === null) throw new Error(`Invalid login: ${login}`)
      const key = await store.key()
      const current = await store.read()
      const stored: UserToken = { access: encryptToken(token, key) }

      if (update.id !== undefined) {
        if (update.id === null || update.id === '') delete stored.id
        else stored.id = update.id
      } else if (current?.token?.id !== undefined) {
        stored.id = current.token.id
      }
      if (update.expiresAt !== undefined) {
        if (update.expiresAt === null || update.expiresAt === '') delete stored.expiresAt
        else stored.expiresAt = update.expiresAt
      } else if (current?.token?.expiresAt !== undefined) {
        stored.expiresAt = current.token.expiresAt
      }
      if (update.refreshToken !== undefined) {
        if (update.refreshToken === null || update.refreshToken === '') delete stored.refresh
        else stored.refresh = encryptToken(update.refreshToken, key)
      } else if (current?.token?.refresh !== undefined) {
        stored.refresh = current.token.refresh
      }

      await store.write({ connection: current?.connection, token: stored })
    })
  }

  saveConnectionDetails(login: string, connection: ConnectionRecord): Promise<void> {
    return this.serialize(async () => {
      const store = this.userStore(login)
      if (store === null) throw new Error(`Invalid login: ${login}`)
      const current = await store.read()
      const details: UserConnection = {
        githubRepoId: connection.githubRepoId,
        repoFullName: connection.repoFullName,
        defaultBranch: connection.defaultBranch,
      }
      await store.write({ connection: details, token: current?.token })
    })
  }

  /**
   * The repository of a login is disconnected. The GitHub token stays, so another
   * repository can be picked without a new sign-in.
   */
  deleteConnection(login: string): Promise<void> {
    return this.serialize(async () => {
      const store = this.userStore(login)
      if (store === null) return
      const current = await store.read()
      if (current === null) return
      await store.write({ token: current.token })
    })
  }

  getConnection(login: string): Promise<ConnectionRecord | null> {
    return this.serialize(async () => {
      const store = this.userStore(login)
      if (store === null) return null
      const current = await store.read()
      if (current === null) return null
      const details = current.connection
      const token = current.token
      if (details === undefined && token === undefined) return null

      const key = await store.key()
      return {
        githubRepoId: details?.githubRepoId ?? 0,
        repoFullName: details?.repoFullName ?? '',
        defaultBranch: details?.defaultBranch ?? '',
        // The path of the clone comes from the login and the state directory, never
        // from a file that can be edited.
        repoPath: details === undefined ? '' : repoPathFor(this.stateDir, login),
        githubToken: token === undefined ? '' : decryptToken(token.access, key),
        tokenExpiresAt: token?.expiresAt ?? null,
        refreshToken:
          token?.refresh === undefined ? '' : decryptToken(token.refresh, key),
      }
    })
  }

  /** The id of the sign-in the token of a login belongs to. */
  private async currentTokenId(login: string): Promise<string | undefined> {
    const store = this.userStore(login)
    if (store === null) return undefined
    const current = await store.read()
    return current?.token?.id
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      await this.ready
      return operation()
    }
    const result = this.queue.then(run, run)
    this.queue = result.catch(() => {})
    return result
  }

  private async readAuth(): Promise<StoredAuth> {
    let raw: string
    try {
      raw = await readFile(this.storePath, 'utf8')
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return emptyAuth()
      throw error
    }
    return parseAuth(raw)
  }

  private async writeAuth(auth: StoredAuth): Promise<void> {
    const tempPath = path.join(
      this.stateDir,
      `.bb-auth.${randomBytes(8).toString('hex')}.tmp`
    )
    try {
      await writeFile(tempPath, JSON.stringify(auth), { mode: FILE_MODE })
      await rename(tempPath, this.storePath)
    } catch (error) {
      await unlink(tempPath).catch(() => {})
      throw error
    }
  }

  /**
   * The store of an older version held the token of every login in one file, with one
   * key that decrypted all of them. The tokens move into the store of their own login,
   * each with a key of its own, and the shared key is gone.
   *
   * A login that cannot be migrated — its key is gone or unreadable — loses its token:
   * the user signs in again.
   */
  private async migrateLegacy(): Promise<void> {
    const running = migrations.get(this.stateDir)
    if (running !== undefined) {
      await running
      return
    }
    const migration = this.runMigration().finally(() => {
      migrations.delete(this.stateDir)
    })
    migrations.set(this.stateDir, migration)
    await migration
  }

  private async runMigration(): Promise<void> {
    let raw: string
    try {
      raw = await readFile(this.storePath, 'utf8')
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return
      throw error
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return
    }
    if (!isRecord(parsed)) return

    const legacy = legacyAuth(parsed)
    if (legacy === null) return

    const logins = new Set([
      ...Object.keys(legacy.connections),
      ...Object.keys(legacy.tokens),
    ])
    if (logins.size === 0) return

    const legacyKey = await this.readLegacyKey()
    for (const login of logins) {
      if (!isSafeSegment(login)) continue
      const store = UserStore.for(this.stateDir, login)
      const key = await store.key()
      const auth: UserAuth = {}

      const connection = legacy.connections[login]
      if (connection !== undefined) {
        auth.connection = {
          githubRepoId: connection.githubRepoId,
          repoFullName: connection.repoFullName,
          defaultBranch: connection.defaultBranch,
        }
      }

      const token = legacy.tokens[login]
      if (token !== undefined) {
        const migrated = this.migrateToken(token, legacyKey, key)
        if (migrated !== null) auth.token = migrated
      }

      if (auth.connection !== undefined || auth.token !== undefined) {
        await store.write(auth)
      }
    }

    // The store of the app keeps the index of the logins, the sessions and the states.
    const index = parseAuth(JSON.stringify({
      users: parsed.users ?? {},
      sessions: parsed.sessions ?? {},
      states: parsed.states ?? {},
    }))
    await this.writeAuth(index)
    await unlink(path.join(this.stateDir, LEGACY_KEY_FILE)).catch(() => {})
  }

  /**
   * A token of the older store: encrypted with the shared key. It is decrypted with
   * that key and encrypted again with the key of the login.
   */
  private migrateToken(
    value: LegacyToken,
    legacyKey: Buffer | null,
    key: Buffer
  ): UserToken | null {
    if (legacyKey === null) return null
    const access = parseEnvelope(value.access)
    if (access === null) return null

    let plain: string
    try {
      plain = decryptToken(access, legacyKey)
    } catch {
      return null
    }
    const token: UserToken = { access: encryptToken(plain, key) }

    const refresh = parseEnvelope(value.refresh)
    if (refresh !== null) {
      try {
        token.refresh = encryptToken(decryptToken(refresh, legacyKey), key)
      } catch {
        // A refresh token that cannot be read is dropped, the sign-in still works.
      }
    }
    if (typeof value.expiresAt === 'string' && value.expiresAt !== '') {
      token.expiresAt = value.expiresAt
    }
    if (typeof value.id === 'string' && value.id !== '') token.id = value.id
    return token
  }

  /** The key of the older store: it decrypts every token of every login. */
  private async readLegacyKey(): Promise<Buffer | null> {
    try {
      const key = await readFile(path.join(this.stateDir, LEGACY_KEY_FILE))
      return key.length === KEY_BYTES ? key : null
    } catch {
      return null
    }
  }
}
