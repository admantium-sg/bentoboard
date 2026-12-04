import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { readdir, rm } from 'node:fs/promises'
import path from 'node:path'

import { authStore, SESSION_COOKIE } from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'
import { repoPathFor } from '@/lib/git/state'
import { clearSyncStatus, getSyncStatus } from '@/lib/git/status'

/**
 * The repository of the signed-in user.
 * GET /api/github/connection
 */
export async function GET(request: NextRequest) {
  const config = loadConfig()
  const session = request.cookies.get(SESSION_COOKIE)?.value
  if (session === undefined) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const store = authStore(config)
  const user = await store.userForToken(session)
  if (user === null) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const connection = await store.getConnection(user.login)
  if (connection === null || connection.repoPath === '') {
    return NextResponse.json({ connected: false, repository: '', branch: '', status: null })
  }

  return NextResponse.json({
    connected: true,
    repository: connection.repoFullName,
    branch: connection.defaultBranch,
    status: getSyncStatus(user.login),
  })
}

/**
 * Disconnect the repository.
 * DELETE /api/github/connection
 *
 * The GitHub token stays: the sign-in is kept, another repository can be picked without
 * a new sign-in. The checkout of the login is deleted — the path comes from the login and
 * the state directory, never from a file that can be edited.
 */
export async function DELETE(request: NextRequest) {
  const config = loadConfig()
  const session = request.cookies.get(SESSION_COOKIE)?.value
  if (session === undefined) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const store = authStore(config)
  const user = await store.userForToken(session)
  if (user === null) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const connection = await store.getConnection(user.login)
  if (connection === null) {
    return NextResponse.json({ error: 'No GitHub repository is connected' }, { status: 409 })
  }

  const stateDir = config.stateDir
  const expected = repoPathFor(stateDir, user.login)
  const removed: string[] = []

  try {
    // The checkout of the login, and the copies a reconnect left behind.
    const parent = path.dirname(expected)
    const entries = await readdir(parent).catch(() => [] as string[])
    for (const entry of entries) {
      if (entry !== 'repo' && !entry.startsWith('repo.previous-')) continue
      await rm(path.join(parent, entry), { recursive: true, force: true })
      removed.push(entry)
    }

    // A clone that points somewhere else is only removed when it is inside the state
    // directory. A path outside of it is left alone.
    const stored = connection.repoPath
    if (stored !== '' && path.resolve(stored) !== path.resolve(expected)) {
      const inside = path.resolve(stored).startsWith(path.resolve(stateDir) + path.sep)
      if (inside) {
        await rm(stored, { recursive: true, force: true })
        removed.push(path.relative(stateDir, stored))
      }
    }

    await store.deleteConnection(user.login)
    clearSyncStatus(user.login)
  } catch (error) {
    console.error('Error in /api/github/connection:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }

  return NextResponse.json({ success: true, removed })
}
