import { NextRequest, NextResponse } from 'next/server'

import { loadConfig } from './lib/git/config'

const STATIC_ASSET = /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|mjs|map|woff2?|ttf)$/i
// `/connect` is public: the session cookie is `strict`, so it is not sent on the
// redirect that follows the sign-in with GitHub. The page itself asks the API,
// and the API answers with the session.
// `/api/health` is public: a health check carries no cookie.
const PUBLIC_PATHS = new Set(['/', '/connect', '/api/me', '/api/logout', '/api/health'])

function crossSiteWrite(request: NextRequest, allowedOrigin: string): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return false
  if (request.headers.get('sec-fetch-site') === 'cross-site') return true
  const origin = request.headers.get('origin')
  return origin !== null && origin !== allowedOrigin
}

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  if (pathname.startsWith('/_next/') || STATIC_ASSET.test(pathname)) return NextResponse.next()

  const config = loadConfig()
  if (crossSiteWrite(request, config.appOrigin)) {
    return new NextResponse('Invalid origin', { status: 403 })
  }
  if (PUBLIC_PATHS.has(pathname) || pathname.startsWith('/api/auth/github')) {
    return NextResponse.next()
  }
  if (request.cookies.has('bb_session')) return NextResponse.next()
  return NextResponse.redirect(new URL('/', config.appOrigin), { status: 302 })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|mjs|map|woff2?|ttf)$).*)'],
}
