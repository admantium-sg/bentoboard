import { NextResponse } from 'next/server'

import { APP_NAME, readVersion } from '@/lib/version'

/**
 * The health of the deployment.
 * GET /api/health
 *
 * The route is public: a health check carries no cookie, and it reads no
 * session, no workspace and no repository. The answer carries the build
 * metadata of the running build — the same values the version badge of the
 * app shows.
 */
export async function GET() {
  const { version, commit } = readVersion()
  return NextResponse.json({ application: APP_NAME, version, commit })
}
