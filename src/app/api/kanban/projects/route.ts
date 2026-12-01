import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { BOARD_ROOT } from '@/lib/board'
import { PHASES } from '@/lib/phases'
import { isSafeSegment, unsafePathStatus } from '@/lib/path-guard'
import { phaseTicketCounts, subdirectoryNames } from '@/lib/git/ticket-source'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

interface ProjectInfo {
  slug: string
  name: string
  acronym: string
  color: string
  ticketCounts: Record<string, number>
  totalTickets: number
}

/**
 * List all kanban projects
 * GET /api/kanban/projects
 */
export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const boardRoot = `${workspaceRoot}/${BOARD_ROOT}`

    const projectDirs = (await subdirectoryNames(workspaceRoot, BOARD_ROOT)).filter(
      (name) => isSafeSegment(name) && name !== 'sessions'
    )

    const projects: ProjectInfo[] = await Promise.all(
      projectDirs.map(async (slug) => {
        const ticketCounts: Record<string, number> = {}
        let totalTickets = 0

        const counts = await phaseTicketCounts(workspaceRoot, `${BOARD_ROOT}/${slug}`)
        PHASES.forEach((phase) => {
          ticketCounts[phase] = counts[phase] ?? 0
          totalTickets += ticketCounts[phase]
        })

        // Generate project name from slug
        const name = slug
          .split(/[-_]/)
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ')

        // Extract acronym from slug (first letters or specific pattern)
        const acronymMatch = slug.match(/^([A-Z]{2,})/)
        const acronym = acronymMatch ? acronymMatch[1] : slug.slice(0, 4).toUpperCase()

        // Generate color from project name
        const color = stringToColor(slug)

        return {
          slug,
          name,
          acronym,
          color,
          ticketCounts,
          totalTickets,
        }
      })
    )

    return NextResponse.json({
      projects,
      workspace: boardRoot,
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    console.error('Error in /api/kanban/projects:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * Generate a consistent color from a string
 */
function stringToColor(str: string): string {
  const colors = [
    '#3B82F6', // Blue
    '#8B5CF6', // Purple
    '#EC4899', // Pink
    '#F59E0B', // Amber
    '#10B981', // Emerald
    '#06B6D4', // Cyan
    '#EF4444', // Red
    '#6366F1', // Indigo
  ]

  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }

  return colors[Math.abs(hash) % colors.length]
}
