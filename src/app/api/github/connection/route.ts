import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { removeClone } from '@/lib/auth/cleanup'
import { authStore } from '@/lib/auth/github'
import { sessionUser, unauthorizedResponse } from '@/lib/auth/session-request'
import { loadConfig } from '@/lib/git/config'
import { clearSyncStatus, getSyncStatus } from '@/lib/git/status'

/**
 * The repository of the signed-in user.
 * GET /api/github/connection
 */
export async function GET(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)
  const { user, failure } = await sessionUser(request, store)
  if (user === null) return unauthorizedResponse(failure)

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
 * the state directory, never from a file that can be edited. The Logout in the Settings
 * calls `/api/logout`, which deletes the sign-in as well.
 */
export async function DELETE(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)
  const { user, failure } = await sessionUser(request, store)
  if (user === null) return unauthorizedResponse(failure)

  const connection = await store.getConnection(user.login)
  if (connection === null) {
    return NextResponse.json({ error: 'No GitHub repository is connected' }, { status: 409 })
  }

  try {
    const removed = await removeClone(config.stateDir, user.login, connection.repoPath)
    await store.deleteConnection(user.login)
    clearSyncStatus(user.login)
    return NextResponse.json({ success: true, removed })
  } catch (error) {
    console.error('Error in /api/github/connection:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
