import type { KanbanPhase } from '@/lib/types'

/**
 * The look of a lane of the board.
 *
 * The board of a project and the board of a horizon show the same eight
 * lanes, so the label and the color of a lane live in one place.
 */
export const PHASE_CONFIG: Record<KanbanPhase, { label: string; color: string; className: string }> = {
  backlog: { label: 'Backlog', color: '#60A5FA', className: 'bg-blue-500' },
  'to-do': { label: 'To Do', color: '#A78BFA', className: 'bg-purple-500' },
  'in-progress': { label: 'In Progress', color: '#F59E0B', className: 'bg-amber-500' },
  'in-review': { label: 'In Review', color: '#EC4899', className: 'bg-pink-500' },
  'pull-request': { label: 'Pull Request', color: '#8B5CF6', className: 'bg-violet-500' },
  blocked: { label: 'Blocked', color: '#EF4444', className: 'bg-red-500' },
  cancelled: { label: 'Cancelled', color: '#6B7280', className: 'bg-gray-500' },
  done: { label: 'Done', color: '#10B981', className: 'bg-emerald-500' },
}
