import type { TicketTask } from './types'
import { taskMarkerInLine, toggleTaskLine } from './task-list'


function taskTextInLine(line: string): string | null {
  const marker = taskMarkerInLine(line)
  if (marker === null) return null
  return line.slice(marker.index + 3).trim()
}

export function taskLineInFile(content: string, task: TicketTask): number | null {
  const lines = content.split('\n')
  const candidate = task.line

  if (candidate !== undefined && candidate >= 1 && candidate <= lines.length) {
    if (taskTextInLine(lines[candidate - 1]) === task.text) return candidate
  }

  for (let index = 0; index < lines.length; index++) {
    if (taskTextInLine(lines[index]) === task.text) return index + 1
  }

  return null
}

export interface TaskToggleResult {
  ok: boolean
  error?: string
  conflict?: boolean
}

export async function toggleTicketTask(
  project: string,
  id: string,
  task: TicketTask
): Promise<TaskToggleResult> {
  const url = `/api/kanban/ticket/${project}/${id}/content`

  const read = await fetch(url)
  if (!read.ok) return { ok: false, error: 'The ticket file could not be read' }

  const data = (await read.json().catch(() => ({}))) as { content?: unknown; hash?: unknown }
  const content = typeof data.content === 'string' ? data.content : ''
  const hash = typeof data.hash === 'string' ? data.hash : ''

  const line = taskLineInFile(content, task)
  if (line === null) return { ok: false, error: 'The task is not in the ticket file any more' }

  const flipped = toggleTaskLine(content, line)
  if (flipped === null) return { ok: false, error: 'The task is not in the ticket file any more' }

  const write = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: flipped, expectedHash: hash }),
  })

  if (write.status === 409) {
    const conflict = (await write.json().catch(() => ({}))) as { message?: unknown }
    return {
      ok: false,
      conflict: true,
      error:
        typeof conflict.message === 'string'
          ? conflict.message
          : 'The ticket changed since the board was read',
    }
  }

  if (!write.ok) return { ok: false, error: 'The ticket file could not be written' }

  return { ok: true }
}
