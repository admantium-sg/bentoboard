/**
 * The task list of a markdown document.
 *
 * A task is a list item whose marker is a checkbox: `- [ ] write the report`.
 * The box of the rendered document is a control — a click flips the marker of
 * that line and the file is written through the normal document path.
 *
 * The module is pure: it works on the text of the file, not on the tree of the
 * parser. Every byte of the file outside the flipped marker stays as it is.
 */

/** The marker of a task item: the bracket with the state inside. */
const TASK_MARKER = /\[([ xX])\]/

/**
 * The bullet of a list item, with everything that stands in front of it.
 *
 * A task item is a bullet with a marker behind it. The bullet is `-`, `*` or
 * `+`; a task inside a blockquote carries the `>` of the quote in front of it.
 */
const TASK_BULLET = /^[ \t]*(?:>[ \t]*)*(?:[-*+])[ \t]+/

/** The marker of a task item in one line of the file. */
export interface TaskMarker {
  /** The place of the `[` in the line. */
  index: number
  /** Is the task done? */
  checked: boolean
}

/**
 * The marker of a task item in a line of the file.
 *
 * `null` comes back for a line that does not hold a task — a normal list item,
 * a line of prose or an empty line.
 */
export function taskMarkerInLine(line: string): TaskMarker | null {
  const bullet = TASK_BULLET.exec(line)
  if (bullet === null) return null

  const rest = line.slice(bullet[0].length)
  const marker = TASK_MARKER.exec(rest)
  if (marker === null) return null

  return {
    index: bullet[0].length + marker.index,
    checked: marker[1] !== ' ',
  }
}

/**
 * The content of the file with the task of the given line flipped.
 *
 * The line is a number in the file, counted from 1. A done task becomes open,
 * an open task becomes done. `null` comes back when the line does not hold a
 * task — the file is then left alone.
 */
export function toggleTaskLine(content: string, line: number): string | null {
  const lines = content.split('\n')
  const index = line - 1
  if (index < 0 || index >= lines.length) return null

  const marker = taskMarkerInLine(lines[index])
  if (marker === null) return null

  const source = lines[index]
  const state = marker.checked ? '[ ]' : '[x]'
  lines[index] = source.slice(0, marker.index) + state + source.slice(marker.index + 3)

  return lines.join('\n')
}
