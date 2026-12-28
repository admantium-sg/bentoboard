
const TASK_MARKER = /\[([ xX])\]/

const TASK_BULLET = /^[ \t]*(?:>[ \t]*)*(?:[-*+])[ \t]+/

export interface TaskMarker {
  index: number
  checked: boolean
}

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
