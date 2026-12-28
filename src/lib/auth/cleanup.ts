import 'server-only'

import { readdir, rm } from 'node:fs/promises'
import path from 'node:path'

import { clearSyncStatus } from '../git/status'
import { repoPathFor } from '../git/state'
import { isSafeSegment } from '../path-guard'
import type { ConnectionRecord } from './session-store'


export interface CleanupStore {
  deleteAuthData(login: string): Promise<void>
}

export interface LogoutStore extends CleanupStore {
  getConnection(login: string): Promise<ConnectionRecord | null>
}

export async function removeClone(
  stateDir: string,
  login: string,
  storedPath = ''
): Promise<string[]> {
  if (!isSafeSegment(login)) return []

  const expected = repoPathFor(stateDir, login)
  const removed: string[] = []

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

export async function clearCredentials(store: CleanupStore, login: string): Promise<void> {
  await store.deleteAuthData(login)
  clearSyncStatus(login)
}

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
