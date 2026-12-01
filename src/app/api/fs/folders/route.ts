import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT } from '@/lib/board'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * List all folders in the workspace (excluding specified ones)
 * GET /api/fs/folders
 */
export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const { searchParams } = new URL(request.url)
    const exclude = searchParams.get('exclude')?.split(',') || [BOARD_ROOT]

    if (!fs.existsSync(workspaceRoot)) {
      return NextResponse.json({
        folders: [],
        workspace: workspaceRoot,
        message: 'Workspace not found',
      })
    }

    const entries = fs.readdirSync(workspaceRoot, { withFileTypes: true })
    const folders = entries
      .filter((entry) => {
        if (!entry.isDirectory()) return false
        if (exclude.includes(entry.name)) return false
        // Skip hidden directories
        if (entry.name.startsWith('.')) return false
        return true
      })
      .map((entry) => {
        const folderPath = path.join(workspaceRoot, entry.name)
        const stats = fs.statSync(folderPath)
        return {
          name: entry.name,
          displayName: entry.name
            .split('-')
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' '),
          path: entry.name,
          modifiedAt: stats.mtime.toISOString(),
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))

    return NextResponse.json({
      folders,
      workspace: workspaceRoot,
      count: folders.length,
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/fs/folders:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
