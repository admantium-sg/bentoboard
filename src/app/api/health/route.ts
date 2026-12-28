import { NextResponse } from 'next/server'

import { APP_NAME, readVersion } from '@/lib/version'

export async function GET() {
  const { version, commit } = readVersion()
  return NextResponse.json({ application: APP_NAME, version, commit })
}
