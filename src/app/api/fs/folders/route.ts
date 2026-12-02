import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { lastCommitTime, listTree, type GitRepo } from '@/lib/git/repo'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * List the top level folders of the repository (excluding specified ones)
 * GET /api/fs/folders
 */
export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const { searchParams } = new URL(request.url)
    const exclude = searchParams.get('exclude')?.split(',') || []
    const repo: GitRepo = { dir: workspaceRoot, env: process.env }

    const modifiedAt = await lastCommitTime(repo)
    const entries = await listTree(repo, 'HEAD', '')

    const folders = entries
      .filter((entry) => {
        if (entry.type !== 'tree') return false
        if (exclude.includes(entry.path)) return false
        // Skip hidden directories
        if (entry.path.startsWith('.')) return false
        return true
      })
      .map((entry) => ({
        name: entry.path,
        displayName: entry.path
          .split('-')
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' '),
        path: entry.path,
        modifiedAt,
      }))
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
