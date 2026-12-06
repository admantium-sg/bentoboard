import { NextResponse, type NextRequest } from 'next/server'

import { authStore } from '@/lib/auth/github'
import { sessionUser, unauthorizedResponse } from '@/lib/auth/session-request'
import { loadConfig } from '@/lib/git/config'
import { getSyncStatus } from '@/lib/git/status'

export async function GET(request: NextRequest) {
  const config = loadConfig()
  const store = authStore(config)
  const { user, failure } = await sessionUser(request, store)
  if (user === null) return unauthorizedResponse(failure)

  return NextResponse.json(getSyncStatus(user.login))
}
