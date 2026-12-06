import 'server-only'

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'
import {
  chmod,
  link,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'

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

interface TokenEnvelope {
  ciphertext: string
  iv: string
  tag: string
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

interface StoredConnection extends Omit<ConnectionRecord, 'githubToken'> {
  token?: TokenEnvelope
}

/** The GitHub token of a login, with the lifetime and the refresh token. */
interface StoredToken {
  access: TokenEnvelope
  refresh?: TokenEnvelope
  /** ISO date when the access token runs out. */
  expiresAt?: string
  /** The id of the sign-in this token belongs to: a new sign-in gets a new one. */
  id?: string
}

interface StoredAuth {
  users: Record<string, UserProfile>
  sessions: Record<string, StoredSession>
  states: Record<string, StoredState>
  connections: Record<string, StoredConnection>
  /** The GitHub token of a login, kept apart from the connection. */
  tokens: Record<string, StoredToken>
}

const STORE_FILE = '.bb-auth.json'
const KEY_FILE = 'secret.key'
const SESSION_TTL_MS = 8 * 60 * 60 * 1000
const STATE_TTL_MS = 10 * 60 * 1000
const IV_BYTES = 12
const KEY_BYTES = 32
const FILE_MODE = 0o600

function emptyAuth(): StoredAuth {
  return { users: {}, sessions: {}, states: {}, connections: {}, tokens: {} }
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

function parseTokenEnvelope(value: unknown): TokenEnvelope | null {
  if (!isRecord(value)) return null
  const { ciphertext, iv, tag } = value
  if (
    typeof ciphertext !== 'string' ||
    typeof iv !== 'string' ||
    typeof tag !== 'string'
  ) {
    return null
  }
  return { ciphertext, iv, tag }
}

function parseConnection(value: unknown): StoredConnection | null {
  if (!isRecord(value)) return null
  const { githubRepoId, repoFullName, defaultBranch, repoPath, token } = value
  const envelope = parseTokenEnvelope(token)
  if (
    typeof githubRepoId !== 'number' ||
    !Number.isFinite(githubRepoId) ||
    typeof repoFullName !== 'string' ||
    typeof defaultBranch !== 'string' ||
    typeof repoPath !== 'string'
  ) {
    return null
  }
  // The token is optional: it moved into its own field, an old store still carries it here.
  return envelope === null
    ? { githubRepoId, repoFullName, defaultBranch, repoPath }
    : { githubRepoId, repoFullName, defaultBranch, repoPath, token: envelope }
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

function parseConnections(value: unknown): Record<string, StoredConnection> {
  if (!isRecord(value)) throw new Error('Invalid auth store')
  const result: Record<string, StoredConnection> = {}
  for (const [key, item] of Object.entries(value)) {
    const parsed = parseConnection(item)
    if (parsed !== null) result[key] = parsed
  }
  return result
}

function parseAuth(raw: string): StoredAuth {
  const parsed: unknown = JSON.parse(raw)
  if (!isRecord(parsed)) throw new Error('Invalid auth store')

  const connections = parseConnections(parsed.connections)
  const tokens = parseTokens(parsed.tokens)

  // The token used to live in the connection record. It moves into its own field, so a
  // repository can be disconnected without losing the sign-in.
  for (const [login, connection] of Object.entries(connections)) {
    if (connection.token === undefined) continue
    if (tokens[login] === undefined) tokens[login] = { access: connection.token }
    delete connection.token
  }

  return {
    users: parseMap(parsed.users, parseProfile),
    sessions: parseMap(parsed.sessions, parseSession),
    states: parseMap(parsed.states, parseStateEntry),
    connections,
    tokens,
  }
}

/**
 * The stored token of a login.
 * The old layout held the envelope of the access token directly, it moves into
 * a field of its own.
 */
function parseStoredToken(value: unknown): StoredToken | null {
  if (!isRecord(value)) return null

  if ('access' in value) {
    const access = parseTokenEnvelope(value.access)
    if (access === null) return null
    const stored: StoredToken = { access }
    const refresh = parseTokenEnvelope(value.refresh)
    if (refresh !== null) stored.refresh = refresh
    if (typeof value.expiresAt === 'string' && Number.isFinite(Date.parse(value.expiresAt))) {
      stored.expiresAt = value.expiresAt
    }
    if (typeof value.id === 'string' && value.id !== '') stored.id = value.id
    return stored
  }

  const access = parseTokenEnvelope(value)
  return access === null ? null : { access }
}

function parseTokens(value: unknown): Record<string, StoredToken> {
  if (value === undefined) return {}
  if (!isRecord(value)) throw new Error('Invalid auth store')
  const result: Record<string, StoredToken> = {}
  for (const [key, item] of Object.entries(value)) {
    const parsed = parseStoredToken(item)
    if (parsed !== null) result[key] = parsed
  }
  return result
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

async function loadKey(stateDir: string): Promise<Buffer> {
  const keyPath = path.join(stateDir, KEY_FILE)

  try {
    const key = await readFile(keyPath)
    if (key.length === KEY_BYTES) {
      await chmod(keyPath, FILE_MODE)
      return key
    }
    if (key.length !== 0) throw new Error('Invalid auth store key')
    // An empty key holds no encrypted data, so an interrupted first write can be retried.
    await unlink(keyPath)
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
  }

  const key = randomBytes(KEY_BYTES)
  const tempPath = path.join(stateDir, `.secret.${randomBytes(8).toString('hex')}.tmp`)
  try {
    await writeFile(tempPath, key, { mode: FILE_MODE })
    try {
      await link(tempPath, keyPath)
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error
      await unlink(tempPath).catch(() => {})
      const existing = await readFile(keyPath)
      if (existing.length !== KEY_BYTES) throw new Error('Invalid auth store key')
      await chmod(keyPath, FILE_MODE)
      return existing
    }
    return key
  } finally {
    await unlink(tempPath).catch(() => {})
  }
}

function encryptToken(token: string, key: Buffer): TokenEnvelope {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])

  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  }
}

function decryptToken(envelope: TokenEnvelope, key: Buffer): string {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(envelope.iv, 'base64')
  )
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ])

  return plaintext.toString('utf8')
}

export class AuthStore {
  private readonly storePath: string
  private readonly keyPromise: Promise<Buffer>
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly stateDir: string,
    private readonly now: () => Date = () => new Date()
  ) {
    this.storePath = path.join(stateDir, STORE_FILE)
    this.keyPromise = mkdir(stateDir, { recursive: true }).then(() => loadKey(stateDir))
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
      if (auth.states[key] === undefined) return
      delete auth.states[key]
      await this.writeAuth(auth)
    })
  }

  /**
   * A new session for a login.
   *
   * The session belongs to the sign-in that created it: the id of the sign-in is
   * kept with the session. A new sign-in rotates the sessions of the login, the
   * earlier ones are gone.
   */
  createSession(login: string, tokenId?: string): Promise<string> {
    return this.serialize(async () => {
      const raw = randomToken()
      const auth = await this.readAuth()
      const id = tokenId ?? auth.tokens[login]?.id
      if (id !== undefined && id !== '') {
        // A new sign-in replaces the sessions of the login: a stolen cookie of the
        // earlier sign-in does not work any more.
        for (const [key, session] of Object.entries(auth.sessions)) {
          if (session.login === login) delete auth.sessions[key]
        }
      }
      const session: StoredSession = {
        login,
        expiresAt: new Date(this.now().getTime() + SESSION_TTL_MS).toISOString(),
      }
      if (id !== undefined && id !== '') session.tokenId = id
      auth.sessions[hashToken(raw)] = session
      await this.writeAuth(auth)
      return raw
    })
  }

  /**
   * The user of a session.
   *
   * A session that belongs to an earlier sign-in is not valid any more: the sign-in
   * was replaced, the session is dropped.
   */
  userForToken(raw: string): Promise<UserProfile | null> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const key = hashToken(raw)
      const session = auth.sessions[key]
      if (session === undefined || Date.parse(session.expiresAt) <= this.now().getTime()) {
        return null
      }

      if (session.tokenId !== undefined) {
        const current = auth.tokens[session.login]?.id
        if (current !== undefined && current !== session.tokenId) {
          delete auth.sessions[key]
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
        const current = auth.tokens[session.login]?.id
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
      if (auth.tokens[login] !== undefined) {
        delete auth.tokens[login]
        changed = true
      }
      if (auth.connections[login] !== undefined) {
        delete auth.connections[login]
        changed = true
      }

      if (!changed) return
      await this.writeAuth(auth)
    })
  }

  saveConnection(login: string, connection: ConnectionRecord): Promise<void> {
    return this.serialize(async () => {
      const key = await this.keyPromise
      const auth = await this.readAuth()
      const { githubToken, ...details } = connection
      auth.connections[login] = { ...details }
      const stored: StoredToken = { access: encryptToken(githubToken, key) }
      // The id of the sign-in belongs to the token, a new repository does not change it.
      const id = auth.tokens[login]?.id
      if (id !== undefined) stored.id = id
      const expiresAt = connection.tokenExpiresAt
      if (typeof expiresAt === 'string' && expiresAt !== '') stored.expiresAt = expiresAt
      const refreshToken = connection.refreshToken
      if (typeof refreshToken === 'string' && refreshToken !== '') {
        stored.refresh = encryptToken(refreshToken, key)
      }
      auth.tokens[login] = stored
      await this.writeAuth(auth)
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
      const key = await this.keyPromise
      const auth = await this.readAuth()
      const stored = auth.tokens[login] ?? { access: encryptToken(token, key) }

      stored.access = encryptToken(token, key)
      if (update.id !== undefined) {
        if (update.id === null || update.id === '') delete stored.id
        else stored.id = update.id
      }
      if (update.expiresAt !== undefined) {
        if (update.expiresAt === null || update.expiresAt === '') delete stored.expiresAt
        else stored.expiresAt = update.expiresAt
      }
      if (update.refreshToken !== undefined) {
        if (update.refreshToken === null || update.refreshToken === '') delete stored.refresh
        else stored.refresh = encryptToken(update.refreshToken, key)
      }
      auth.tokens[login] = stored
      await this.writeAuth(auth)
    })
  }

  saveConnectionDetails(login: string, connection: ConnectionRecord): Promise<void> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const details = {
        githubRepoId: connection.githubRepoId,
        repoFullName: connection.repoFullName,
        defaultBranch: connection.defaultBranch,
        repoPath: connection.repoPath,
      }
      auth.connections[login] = details
      await this.writeAuth(auth)
    })
  }

  /**
   * The repository of a login is disconnected. The GitHub token stays, so another
   * repository can be picked without a new sign-in.
   */
  deleteConnection(login: string): Promise<void> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      delete auth.connections[login]
      await this.writeAuth(auth)
    })
  }

  getConnection(login: string): Promise<ConnectionRecord | null> {
    return this.serialize(async () => {
      const auth = await this.readAuth()
      const stored = auth.connections[login]
      const token = auth.tokens[login]
      if (stored === undefined && token === undefined) return null

      const key = await this.keyPromise
      const details = stored ?? {
        githubRepoId: 0,
        repoFullName: '',
        defaultBranch: '',
        repoPath: '',
      }
      return {
        githubRepoId: details.githubRepoId,
        repoFullName: details.repoFullName,
        defaultBranch: details.defaultBranch,
        repoPath: details.repoPath,
        githubToken: token === undefined ? '' : decryptToken(token.access, key),
        tokenExpiresAt: token?.expiresAt ?? null,
        refreshToken:
          token?.refresh === undefined ? '' : decryptToken(token.refresh, key),
      }
    })
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation)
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
}
