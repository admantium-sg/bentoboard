import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { scanWorkspace } from '@/lib/leave-tracker'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * POST /api/leave-tracker/scan
 * Scan workspace and return all tracked files with current state
 */
export async function POST(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const entries = await scanWorkspace(workspaceRoot)
    return NextResponse.json({ entries })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in leave-tracker scan POST:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
