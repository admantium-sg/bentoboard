import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import { BOARD_ROOT } from '@/lib/board'
import { PHASES, isPhase } from '@/lib/phases'
import { ticketDirectoryExists, ticketFiles, type TicketFile } from '@/lib/git/ticket-source'
import { isSafeSegment, unsafePathStatus } from '@/lib/path-guard'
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
function calculateProjectStats(files: TicketFile[], project: string): Stats {
  const stats: Stats = {
    total: 0,
    byPhase: {},
    completedTasks: 0,
    totalTasks: 0,
    byPriority: { urgent: 0, high: 0, normal: 0, low: 0 },
    averageTaskCompletion: 0,
  }

  for (const phase of PHASES) stats.byPhase[phase] = 0

  for (const file of files) {
    const phase = file.relativePath.split('/')[0]
    if (!isPhase(phase)) continue

    stats.total++
    stats.byPhase[phase]++

    try {
      const parsed = parseTicketMarkdown(file.content, `${BOARD_ROOT}/${project}/${file.relativePath}`, { phase, project })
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

    if (!(await ticketDirectoryExists(workspaceRoot, `${BOARD_ROOT}/${project}`))) {
      return NextResponse.json(
        { error: 'Project not found', project },
        { status: 404 }
      )
    }

    const stats = calculateProjectStats(await ticketFiles(workspaceRoot, `${BOARD_ROOT}/${project}`), project)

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
