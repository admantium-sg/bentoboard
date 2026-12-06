import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { authStore } from '@/lib/auth/github'
import { sessionUser, unauthorizedResponse } from '@/lib/auth/session-request'
import { loadConfig } from '@/lib/git/config'
import { syncConnection } from '@/lib/git/sync'

/**
 * Bring the clone in line with the remote, now.
 * POST /api/git/sync
 *
 * The work of the loop of `src/instrumentation.ts`, on demand: it fetches the remote,
 * rebases the local changes and publishes what is left. A conflict follows the rule of
 * BENTO-055: the clone follows the remote and the status names the files.
 */
export async function POST(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)
  const { user, failure } = await sessionUser(request, store)
  if (user === null) return unauthorizedResponse(failure)

  const connection = await store.getConnection(user.login)
  if (connection === null || connection.repoPath === '') {
    return NextResponse.json({ error: 'No GitHub repository is connected' }, { status: 409 })
  }

  try {
    const status = await syncConnection(connection)
    return NextResponse.json({ status })
  } catch (error) {
    console.error('Error in /api/git/sync:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
