import { parse as parseYaml, parseDocument, type Document } from 'yaml'

/**
 * The frontmatter of a markdown file.
 *
 * The frontmatter is the block between the two `---` fences at the top of a file. It
 * holds the metadata of the file — the name of a skill, its description — and is not
 * part of the document itself.
 */

/** One field of a frontmatter block. */
export interface FrontmatterField {
  key: string
  value: unknown
}

export interface Frontmatter {
  /** The fields of the block. Null when the file carries no frontmatter at all. */
  fields: FrontmatterField[] | null
  /** The content of the file without the frontmatter block. */
  body: string
  /** The raw block, when it could not be read as a list of fields. */
  raw: string | null
  /** Why the block could not be read. */
  error: string | null
}

const OPENING_FENCE = /^---[ \t]*\r?\n/
const CLOSING_FENCE = /^---[ \t]*(?:\r?\n|$)/m

/**
 * Separate the frontmatter of a markdown file from its body.
 *
 * A file without frontmatter, an empty frontmatter and a malformed frontmatter all
 * come back without an error: the body is always the file without the block.
 */
export function splitFrontmatter(content: string): Frontmatter {
  const opening = OPENING_FENCE.exec(content)
  if (opening === null) {
    return { fields: null, body: content, raw: null, error: null }
  }

  const rest = content.slice(opening[0].length)
  const closing = CLOSING_FENCE.exec(rest)
  if (closing === null) {
    // The file opens with a rule, not with a frontmatter block.
    return { fields: null, body: content, raw: null, error: null }
  }

  const raw = rest.slice(0, closing.index).replace(/\r?\n$/, '')
  const body = rest.slice(closing.index + closing[0].length)

  let parsed: unknown
  try {
    parsed = parseYaml(raw)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The frontmatter is not valid YAML'
    return { fields: null, body, raw, error: message }
  }

  if (parsed === null || parsed === undefined) {
    // An empty block holds no fields.
    return { fields: [], body, raw: null, error: null }
  }

  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { fields: null, body, raw, error: 'The frontmatter is not a list of fields' }
  }

  const fields = Object.entries(parsed as Record<string, unknown>).map(([key, value]) => ({ key, value }))
  return { fields, body, raw: null, error: null }
}

/**
 * Write a value into the frontmatter of a file without touching the other keys.
 *
 * The block is read as a YAML document and written again from it, so a comment,
 * a quoting and the shape of the other keys survive the write. A block that
 * cannot be read comes back unchanged — a write never throws the data of a
 * file away.
 *
 * A value of `null` removes the key.
 */
export function setFrontmatterValue(content: string, key: string, value: unknown): string {
  const opening = OPENING_FENCE.exec(content)
  if (opening === null) return content

  const rest = content.slice(opening[0].length)
  const closing = CLOSING_FENCE.exec(rest)
  if (closing === null) return content

  const raw = rest.slice(0, closing.index).replace(/\r?\n$/, '')
  const document = parseYamlDocument(raw)
  if (document === null) return content

  if (value === null) document.delete(key)
  else document.set(key, value)

  const yaml = document.toString().replace(/\n+$/, '')
  return `${content.slice(0, opening[0].length)}${yaml}\n${rest.slice(closing.index)}`
}

/** The block of a frontmatter as a YAML document, null when it cannot be read. */
function parseYamlDocument(raw: string): Document | null {
  try {
    const document = parseDocument(raw)
    if (document.errors.length > 0) return null
    return document
  } catch {
    return null
  }
}

/**
 * The title of a file that carries frontmatter: the `name` or the `title` field.
 * The fallback is used when the file has no frontmatter or no such field.
 */
export function frontmatterTitle(fields: FrontmatterField[] | null, fallback: string): string {
  if (fields === null) return fallback

  for (const key of ['name', 'title']) {
    const field = fields.find((candidate) => candidate.key === key)
    if (field === undefined) continue
    if (typeof field.value === 'string' && field.value.trim() !== '') return field.value.trim()
  }

  return fallback
}
