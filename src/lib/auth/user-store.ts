import 'server-only'

import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { loginDirFor } from '../git/state'
import { loadOrCreateKey, type TokenEnvelope } from './secret'

export const DIR_MODE = 0o700
export const FILE_MODE = 0o600

const STORE_FILE = 'auth.json'
const KEY_FILE = 'secret.key'

export interface UserConnection {
  githubRepoId: number
  repoFullName: string
  defaultBranch: string
}

export interface UserToken {
  access: TokenEnvelope
  refresh?: TokenEnvelope
  expiresAt?: string
  id?: string
}

export interface UserAuth {
  connection?: UserConnection
  token?: UserToken
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorCode(error: unknown): string | undefined {
  return isRecord(error) && typeof error.code === 'string' ? error.code : undefined
}

export function parseEnvelope(value: unknown): TokenEnvelope | null {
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

function parseConnection(value: unknown): UserConnection | null {
  if (!isRecord(value)) return null
  const { githubRepoId, repoFullName, defaultBranch } = value
  if (
    typeof githubRepoId !== 'number' ||
    !Number.isFinite(githubRepoId) ||
    typeof repoFullName !== 'string' ||
    typeof defaultBranch !== 'string'
  ) {
    return null
  }
  return { githubRepoId, repoFullName, defaultBranch }
}

function parseToken(value: unknown): UserToken | null {
  if (!isRecord(value)) return null
  const access = parseEnvelope(value.access)
  if (access === null) return null

  const token: UserToken = { access }
  const refresh = parseEnvelope(value.refresh)
  if (refresh !== null) token.refresh = refresh
  if (typeof value.expiresAt === 'string' && value.expiresAt !== '') {
    token.expiresAt = value.expiresAt
  }
  if (typeof value.id === 'string' && value.id !== '') token.id = value.id
  return token
}

export function parseUserAuth(raw: string): UserAuth {
  const parsed: unknown = JSON.parse(raw)
  if (!isRecord(parsed)) throw new Error('Invalid auth store')

  const auth: UserAuth = {}
  const connection = parseConnection(parsed.connection)
  if (connection !== null) auth.connection = connection
  const token = parseToken(parsed.token)
  if (token !== null) auth.token = token
  return auth
}

export class UserStore {
  constructor(readonly dir: string) {}

  static for(stateDir: string, login: string): UserStore {
    return new UserStore(loginDirFor(stateDir, login))
  }

  get storePath(): string {
    return path.join(this.dir, STORE_FILE)
  }

  get keyPath(): string {
    return path.join(this.dir, KEY_FILE)
  }

  async ensureDir(): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: DIR_MODE })
    await chmod(this.dir, DIR_MODE).catch(() => {})
  }

  async key(): Promise<Buffer> {
    await this.ensureDir()
    return loadOrCreateKey(this.keyPath)
  }

  async read(): Promise<UserAuth | null> {
    let raw: string
    try {
      raw = await readFile(this.storePath, 'utf8')
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return null
      throw error
    }
    return parseUserAuth(raw)
  }

  async write(auth: UserAuth): Promise<void> {
    await this.ensureDir()
    const tempPath = path.join(this.dir, `.auth.${randomBytes(8).toString('hex')}.tmp`)
    try {
      await writeFile(tempPath, JSON.stringify(auth), { mode: FILE_MODE })
      await rename(tempPath, this.storePath)
    } catch (error) {
      await unlink(tempPath).catch(() => {})
      throw error
    }
  }

  async remove(): Promise<void> {
    await unlink(this.storePath).catch(() => {})
    await unlink(this.keyPath).catch(() => {})
    await unlink(path.join(this.dir, 'askpass.sh')).catch(() => {})
  }
}
