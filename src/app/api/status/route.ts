import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { listTree, readBlob, type GitRepo } from '@/lib/git/repo'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

interface AgentStatus {
  agent: string
  state: string
  currentTask: string
  progress: string
  blockers: string[]
  inputFiles: string[]
  outputFiles: string[]
  updatedAt: string
}

/**
 * Get agent status
 * GET /api/status
 *
 * The status files come from the repository, not from the working copy on disk.
 */
export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo = { dir: workspaceRoot, env: process.env }

    const entries = await listTree(repo, 'HEAD:status', '').catch(() => [])
    const jsonFiles = entries.filter(
      (entry) => entry.type === 'blob' && entry.mode !== '120000' && entry.path.endsWith('.json')
    )

    if (jsonFiles.length === 0) {
      return NextResponse.json({
        statuses: [],
        workspace: workspaceRoot,
        message: 'Status directory not found',
      })
    }

    const statuses: AgentStatus[] = []

    for (const entry of jsonFiles) {
      try {
        const content = await readBlob(repo, entry.oid)
        const data = JSON.parse(content)

        // Normalize field names (some use camelCase, some use snake_case)
        statuses.push({
          agent: data.agent || data.agent_name || entry.path.replace('.json', ''),
          state: data.state || data.status || 'unknown',
          currentTask: data.current_task || data.currentTask || data.task || '',
          progress: data.progress || '',
          blockers: data.blockers || data.blocking || [],
          inputFiles: data.input_files || data.inputFiles || [],
          outputFiles: data.output_files || data.outputFiles || [],
          updatedAt: data.updated_at || data.updatedAt || new Date().toISOString(),
        })
      } catch (error) {
        console.error('Failed to parse status file:', entry.path, error)
      }
    }

    // Sort by updated time (newest first)
    statuses.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())

    return NextResponse.json({
      statuses,
      workspace: workspaceRoot,
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/status:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
