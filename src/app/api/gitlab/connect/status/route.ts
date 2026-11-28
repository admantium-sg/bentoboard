import { NextResponse, type NextRequest } from 'next/server'

import { authStore, SESSION_COOKIE } from '@/lib/auth/github'
import { loadConfig } from '@/lib/git/config'
import { getConnectStatus } from '@/lib/git/connect'

export async function GET(request: NextRequest) {
  const config = loadConfig()
  if (config.kind !== 'gitlab') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const session = request.cookies.get(SESSION_COOKIE)?.value
  if (session === undefined) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const user = await authStore(config).userForToken(session)
  if (user === null) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  return NextResponse.json(getConnectStatus(user.login))
}
