import 'server-only'

import { readdir, rm } from 'node:fs/promises'
import path from 'node:path'

import { clearSyncStatus } from '../git/status'
import { repoPathFor } from '../git/state'
import { isSafeSegment } from '../path-guard'
import type { ConnectionRecord } from './session-store'

/**
 * The cleanup of the local auth data.
 *
 * Every way that ends a sign-in — the logout, an expired session, a token that GitHub
 * refused — goes through this module, so the paths cannot drift apart.
 */

/** The part of the store the cleanup needs. */
export interface CleanupStore {
  /** All the local auth data of a login is deleted. */
  deleteAuthData(login: string): Promise<void>
}

/** The part of the store the logout needs. */
export interface LogoutStore extends CleanupStore {
  /** The connection record of a login. */
  getConnection(login: string): Promise<ConnectionRecord | null>
}

/**
 * The checkout of a login.
 *
 * The path comes from the login and the state directory, never from a file that can
 * be edited. A clone that points somewhere else is only removed when it is inside the
 * state directory; a path outside of it is left alone.
 */
export async function removeClone(
  stateDir: string,
  login: string,
  storedPath = ''
): Promise<string[]> {
  // A login that is not a valid name never becomes a path segment.
  if (!isSafeSegment(login)) return []

  const expected = repoPathFor(stateDir, login)
  const removed: string[] = []

  // The checkout of the login, and the copies a reconnect left behind.
  const parent = path.dirname(expected)
  const entries = await readdir(parent).catch(() => [] as string[])
  for (const entry of entries) {
    if (entry !== 'repo' && !entry.startsWith('repo.previous-')) continue
    await rm(path.join(parent, entry), { recursive: true, force: true })
    removed.push(entry)
  }

  if (storedPath !== '' && path.resolve(storedPath) !== path.resolve(expected)) {
    const inside = path.resolve(storedPath).startsWith(path.resolve(stateDir) + path.sep)
    if (inside) {
      await rm(storedPath, { recursive: true, force: true })
      removed.push(path.relative(stateDir, storedPath))
    }
  }

  return removed
}

/**
 * The credentials of a login are gone: the sessions, the token and the connection
 * record. The checkout stays — it is workspace data, not a credential. The user signs
 * in again and reuses the clone.
 */
export async function clearCredentials(store: CleanupStore, login: string): Promise<void> {
  await store.deleteAuthData(login)
  clearSyncStatus(login)
}

/**
 * The logout of a login: the credentials and the checkout.
 *
 * The clone is deleted too — the user asked to be gone, not only to sign out.
 */
export async function clearLogin(
  store: LogoutStore,
  stateDir: string,
  login: string
): Promise<string[]> {
  const connection = await store.getConnection(login)
  const removed = await removeClone(stateDir, login, connection?.repoPath ?? '')
  await clearCredentials(store, login)
  return removed
}
