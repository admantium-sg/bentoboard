import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { chmod, link, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** A token on disk: the ciphertext, the iv and the tag of AES-256-GCM. */
export interface TokenEnvelope {
  ciphertext: string
  iv: string
  tag: string
}

const KEY_BYTES = 32
const IV_BYTES = 12
const FILE_MODE = 0o600

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : undefined
}

export function encryptToken(token: string, key: Buffer): TokenEnvelope {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])

  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  }
}

export function decryptToken(envelope: TokenEnvelope, key: Buffer): string {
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

/**
 * The key of a directory.
 *
 * The key is created once and never half written: it lands in a temp file and is
 * linked into place, so a second process either sees the old key or the new one.
 * An empty key file holds no encrypted data, so an interrupted first write is
 * retried instead of failing every sign-in.
 */
export async function loadOrCreateKey(keyPath: string): Promise<Buffer> {
  try {
    const key = await readFile(keyPath)
    if (key.length === KEY_BYTES) {
      await chmod(keyPath, FILE_MODE)
      return key
    }
    if (key.length !== 0) throw new Error('Invalid auth store key')
    await unlink(keyPath)
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
  }

  const key = randomBytes(KEY_BYTES)
  const tempPath = path.join(
    path.dirname(keyPath),
    `.secret.${randomBytes(8).toString('hex')}.tmp`
  )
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
