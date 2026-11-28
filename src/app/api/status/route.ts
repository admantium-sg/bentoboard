import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * Get agent status
 * GET /api/status
 */
export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const getStatusDir = () => `${workspaceRoot}/status`
    if (!fs.existsSync(getStatusDir())) {
      return NextResponse.json({
        statuses: [],
        workspace: workspaceRoot,
        message: 'Status directory not found',
      })
    }

    const entries = fs.readdirSync(getStatusDir())
    const jsonFiles = entries.filter((f) => f.endsWith('.json'))

    const statuses: {
      agent: string
      state: string
      currentTask: string
      progress: string
      blockers: string[]
      inputFiles: string[]
      outputFiles: string[]
      updatedAt: string
    }[] = []

    for (const file of jsonFiles) {
      try {
        const filePath = path.join(getStatusDir(), file)
        const content = fs.readFileSync(filePath, 'utf-8')
        const data = JSON.parse(content)

        // Normalize field names (some use camelCase, some use snake_case)
        statuses.push({
          agent: data.agent || data.agent_name || file.replace('.json', ''),
          state: data.state || data.status || 'unknown',
          currentTask: data.current_task || data.currentTask || data.task || '',
          progress: data.progress || '',
          blockers: data.blockers || data.blocking || [],
          inputFiles: data.input_files || data.inputFiles || [],
          outputFiles: data.output_files || data.outputFiles || [],
          updatedAt: data.updated_at || data.updatedAt || new Date().toISOString(),
        })
      } catch (error) {
        console.error('Failed to parse status file:', file, error)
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
