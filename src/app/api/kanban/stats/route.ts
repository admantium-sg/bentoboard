import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { PHASES } from '@/lib/phases'
import { isSafeSegment, safeChild, unsafePathStatus } from '@/lib/path-guard'
import { parseTicketMarkdown } from '@/lib/parsers/ticketParser'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

interface Stats {
  total: number
  byPhase: Record<string, number>
  completedTasks: number
  totalTasks: number
  byPriority: Record<string, number>
  averageTaskCompletion: number
}

/**
 * Calculate statistics for a project
 */
function calculateProjectStats(projectPath: string, project: string): Stats {
  const stats: Stats = {
    total: 0,
    byPhase: {},
    completedTasks: 0,
    totalTasks: 0,
    byPriority: { urgent: 0, high: 0, normal: 0, low: 0 },
    averageTaskCompletion: 0,
  }

  for (const phase of PHASES) {
    stats.byPhase[phase] = 0
    const phasePath = safeChild(projectPath, phase)

    if (!fs.existsSync(phasePath)) continue

    const files = fs.readdirSync(phasePath, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && entry.name.endsWith('.md'))
      .map((entry) => entry.name)

    for (const file of files) {
      stats.total++
      stats.byPhase[phase]++

      const filePath = path.join(phasePath, file)
      try {
        const content = fs.readFileSync(filePath, 'utf-8')
        const parsed = parseTicketMarkdown(content, filePath, { phase, project })
        if (!parsed.ticket) continue

        const ticket = parsed.ticket
        stats.totalTasks += ticket.tasks.length
        stats.completedTasks += ticket.tasks.filter((task) => task.checked).length

        const priority = ticket.priority?.toLowerCase()
        if (priority !== undefined && stats.byPriority[priority] !== undefined) {
          stats.byPriority[priority]++
        }
      } catch {
        // Skip files that can't be read
      }
    }
  }

  // Calculate average task completion percentage
  if (stats.totalTasks > 0) {
    stats.averageTaskCompletion = (stats.completedTasks / stats.totalTasks) * 100
  }

  return stats
}

/**
 * Get project statistics
 * GET /api/kanban/stats?project=...
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const project = searchParams.get('project')

    if (!isSafeSegment(project)) {
      return NextResponse.json({ error: 'Valid project required' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    const projectPath = safeChild(path.join(workspaceRoot, 'kanban'), project)

    if (!fs.existsSync(projectPath)) {
      return NextResponse.json(
        { error: 'Project not found', project },
        { status: 404 }
      )
    }

    const stats = calculateProjectStats(projectPath, project)

    return NextResponse.json({
      project,
      stats,
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/kanban/stats:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
