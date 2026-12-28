
const OPENING_FENCE = /^---[ \t]*\r?\n/
const CLOSING_FENCE = /^---[ \t]*(?:\r?\n|$)/m

const STATUS_FIELD = /^status[ \t]*:/m

const DONE_STATUS_FIELD = /^status[ \t]*:[ \t]*done[ \t]*$/m

interface RawFrontmatter {
  raw: string | null
  body: string
}

function splitRaw(content: string): RawFrontmatter {
  const opening = OPENING_FENCE.exec(content)
  if (opening === null) return { raw: null, body: content }

  const rest = content.slice(opening[0].length)
  const closing = CLOSING_FENCE.exec(rest)
  if (closing === null) return { raw: null, body: content }

  return {
    raw: rest.slice(0, closing.index).replace(/\r?\n$/, ''),
    body: rest.slice(closing.index + closing[0].length),
  }
}

export function isDoneContent(content: string): boolean {
  const { raw } = splitRaw(content)
  if (raw === null) return false
  return /^status[ \t]*:[ \t]*done[ \t]*$/m.test(raw)
}

export function markDoneContent(content: string): string {
  const { raw, body } = splitRaw(content)
  if (raw === null) return `---\nstatus: done\n---\n\n${content}`

  const lines = raw.split('\n')
  const index = lines.findIndex((line) => STATUS_FIELD.test(line))
  if (index === -1) return `---\n${[...lines, 'status: done'].join('\n')}\n---\n${body}`

  const changed = [...lines]
  changed[index] = 'status: done'
  return `---\n${changed.join('\n')}\n---\n${body}`
}

export function markOpenContent(content: string): string {
  const { raw, body } = splitRaw(content)
  if (raw === null) return content

  const kept = raw.split('\n').filter((line) => !DONE_STATUS_FIELD.test(line))
  if (kept.length === 0) return body
  return `---\n${kept.join('\n')}\n---\n${body}`
}
