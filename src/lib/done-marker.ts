/**
 * The marker of a done file.
 *
 * A markdown file is done when its YAML frontmatter carries `status: done`. The
 * marker lives in the file, so it travels with the document: it is written through
 * the normal document path, committed and pushed like any other content.
 *
 * The module is pure: the server and the client read the marker from the same
 * rules, and the body of a file is never touched.
 */

const OPENING_FENCE = /^---[ \t]*\r?\n/
const CLOSING_FENCE = /^---[ \t]*(?:\r?\n|$)/m

/** A top level `status:` field of a frontmatter block. */
const STATUS_FIELD = /^status[ \t]*:/m

/** A top level `status:` field that says `done`. */
const DONE_STATUS_FIELD = /^status[ \t]*:[ \t]*done[ \t]*$/m

interface RawFrontmatter {
  /** The text of the block, without the fences. Null when the file has no block. */
  raw: string | null
  /** The content of the file without the block. */
  body: string
}

/**
 * The frontmatter block of a file, as raw text.
 *
 * The text is not parsed as YAML here: a file that is edited must keep its
 * frontmatter byte for byte, so the block is cut out and put back unchanged.
 */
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

/** Is the file done? The frontmatter says `status: done`. */
export function isDoneContent(content: string): boolean {
  const { raw } = splitRaw(content)
  if (raw === null) return false
  return /^status[ \t]*:[ \t]*done[ \t]*$/m.test(raw)
}

/**
 * The content of a file that is done.
 *
 * The status is added to an existing frontmatter block or replaces the old one;
 * every other field and the whole body stay byte for byte the same. A file without
 * a frontmatter gets a block that holds the status alone.
 */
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

/**
 * The content of a file that is open again.
 *
 * The status field is removed when it says `done` — that is the marker of this
 * module. A status that says something else (`draft`, `open`) belongs to the
 * file and stays where it is. The block goes away with the marker when nothing
 * else is left in it.
 */
export function markOpenContent(content: string): string {
  const { raw, body } = splitRaw(content)
  if (raw === null) return content

  const kept = raw.split('\n').filter((line) => !DONE_STATUS_FIELD.test(line))
  if (kept.length === 0) return body
  return `---\n${kept.join('\n')}\n---\n${body}`
}
