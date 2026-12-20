import type { TicketTask } from './types'
import { taskMarkerInLine, toggleTaskLine } from './task-list'

/**
 * The toggle of a task of a ticket on the board.
 *
 * A ticket file is a markdown file: the marker of a task is the `[ ]` / `[x]`
 * of its line. A click on the board reads the file, flips the marker of that
 * one line and writes the file back through the normal ticket path — the
 * write checks the hash of the read, so a file that changed in the meantime
 * is not overwritten.
 *
 * The module is pure where it can be: the line of the task is found without a
 * network call, the write is the only part that talks to the server.
 */

/** The text of the task item in a line of the file. */
function taskTextInLine(line: string): string | null {
  const marker = taskMarkerInLine(line)
  if (marker === null) return null
  return line.slice(marker.index + 3).trim()
}

/**
 * The line of a task in the content of a ticket file.
 *
 * The parser gives the line of every task it reads. The line of the model can
 * be stale — the file may have changed since the board was read — so the task
 * is looked up again in the content: the task that sits on the line of the
 * model, or the task with the same text somewhere else in the file.
 *
 * `null` comes back when the file does not hold the task any more.
 */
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

/** The outcome of a toggle of a task. */
export interface TaskToggleResult {
  /** Did the write work? */
  ok: boolean
  /** The message for the error popup — empty when the write worked. */
  error?: string
  /** Did the file change in the meantime? */
  conflict?: boolean
}

/**
 * Flip the marker of a task in the file of a ticket and write it back.
 *
 * The file is read first, the marker of the line of the task is flipped and
 * the file is written with the hash of the read. Every byte outside the
 * flipped marker stays as it is.
 */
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
