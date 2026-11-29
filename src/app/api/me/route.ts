import { NextResponse, type NextRequest } from 'next/server'

import { authStore, SESSION_COOKIE } from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

export async function GET(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'github') return unauthorized()

  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (token === undefined) return unauthorized()

  const store = authStore(config)
  const user = await store.userForToken(token)
  if (user === null) return unauthorized()

  const connection = await store.getConnection(user.login)
  return NextResponse.json({
    user,
    connected: connection !== null && connection.repoFullName !== '',
  })
}
