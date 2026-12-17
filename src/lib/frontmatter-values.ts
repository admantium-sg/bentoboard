/**
 * The values of a frontmatter field.
 *
 * The frontmatter of a file holds metadata: a date, a list of links, a list of tags. The
 * value of a field is a string, and a string is shown as it is — a date shows as
 * `2026-01-24`, a list of links shows as `["https://…"]`, the tags show as one string
 * of `#tags`. That is the data, not the metadata.
 *
 * This module reads the shape of a value and tells the view how to show it:
 *
 * - a **date** is a date — the parts of the value are read, never the timestamp, so
 *   `2026-01-24` is the 24th of January in every timezone;
 * - a **link** is a URL, a path inside the workspace or a ticket reference — a URL opens
 *   in the browser, a path opens the document, a path outside the workspace stays text;
 * - a **tag** is a word without its `#` — the chips do not do anything yet (BENTO-094).
 *
 * Everything else keeps the rendering of today: the value as a string, JSON otherwise.
 */

import { isDocumentPath } from './document-scope'
import { pathHref } from './path-href'

/** How the value of a field is shown. */
export type FrontmatterValueKind = 'plain' | 'date' | 'links' | 'tags'

/** One piece of a value that carries links. */
export interface FrontmatterPart {
  /** A link, a ticket reference or plain text. */
  kind: 'link' | 'ticket' | 'text'
  /** The text of the piece. */
  text: string
  /** The target of the link. Absent for text and for a ticket reference. */
  href?: string
  /** The link leaves the app and opens in a new tab. */
  external?: boolean
}

/** The value of a field, read for the view. */
export interface FrontmatterValue {
  kind: FrontmatterValueKind
  /** The value as it is shown when the field is plain. */
  text: string
  /** The date of the field, `2026-01-24` or `2026-01-24 10:22:03`. */
  date?: string
  /** The tags of the field, without the `#`. */
  tags?: string[]
  /** The pieces of a field that carries links. */
  parts?: FrontmatterPart[]
}

/** A date, with or without a time. The parts are read, never converted. */
const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?(?:Z|[+-]\d{2}:?\d{2})?$/

/** A ticket reference: an acronym of the project and the number of the ticket. */
const TICKET = /^[A-Z][A-Z0-9]{1,9}-\d+$/

/** A URL of the web. */
const URL = /^https?:\/\/\S+$/i

/** The keys that carry tags. */
const TAG_KEYS = ['tags', 'tag', 'keywords', 'labels']

/**
 * The value of a field as a string.
 *
 * A string stays as it is, everything else becomes JSON — a nested object stays on one
 * line. This is the rendering of the fields that are none of the three special shapes.
 */
export function formatPlainValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/**
 * Read a date.
 *
 * The parts of the value are read, not the timestamp: `2026-01-24` is the 24th of
 * January everywhere, the timezone of the browser never shifts it. A time is shown when
 * the value carries one. A value that is not a date comes back as `null`.
 */
export function parseDateValue(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const match = DATE.exec(value.trim())
  if (match === null) return null

  const [, year, month, day, hour, minute, second] = match
  if (hour === undefined) return `${year}-${month}-${day}`
  const time = second === undefined ? `${hour}:${minute}` : `${hour}:${minute}:${second}`
  return `${year}-${month}-${day} ${time}`
}

/**
 * Read the tags of a value.
 *
 * The tags of a field are written as one string of space separated `#tags`, as a list of
 * tags or as a comma separated list. The `#` is not part of the tag.
 */
export function parseTagsValue(key: string, value: unknown): string[] | null {
  const isTagKey = TAG_KEYS.includes(key.trim().toLowerCase())

  if (Array.isArray(value)) {
    if (!value.every((entry) => typeof entry === 'string')) return null
    const tags = value.map((entry) => entry.trim().replace(/^#/, '')).filter((entry) => entry !== '')
    if (tags.length === 0) return null
    return isTagKey ? tags : null
  }

  if (typeof value !== 'string') return null

  const tokens = value.trim().split(/[\s,]+/).filter((token) => token !== '')
  if (tokens.length === 0) return null

  // A field that is not named `tags` only carries tags when the value says so with `#`.
  if (!isTagKey && !tokens.every((token) => token.startsWith('#'))) return null

  const tags = tokens.map((token) => token.replace(/^#/, '')).filter((token) => token !== '')
  if (tags.length === 0) return null
  if (!isTagKey && !value.trim().startsWith('#')) return null
  return tags
}

/**
 * Is the path a document of the workspace?
 *
 * The path guard of the app holds: a path that climbs out of its folder or leaves the
 * workspace is never a document, so it is not offered as a link.
 */
export function isWorkspaceDocumentPath(path: string): boolean {
  if (path.includes('\0')) return false
  if (path.startsWith('/')) return false
  return isDocumentPath(path)
}

/**
 * Read the links of a value.
 *
 * A URL opens in the browser, a path inside the workspace opens the document, a ticket
 * reference is shown as a reference — the route of a ticket needs the project it belongs
 * to, and the frontmatter does not carry it. A path outside the workspace stays text.
 */
export function parseLinkValue(value: unknown): FrontmatterPart[] | null {
  const tokens: string[] = []

  if (typeof value === 'string') {
    tokens.push(...value.split(/\s+/))
  } else if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry !== 'string') continue
      tokens.push(...entry.split(/\s+/))
    }
  } else {
    return null
  }

  const parts: FrontmatterPart[] = []
  for (const raw of tokens) {
    const text = raw.replace(/^[("'`]+/, '').replace(/[)"'`,.;:]+$/, '')
    if (text === '') continue

    if (URL.test(text)) {
      parts.push({ kind: 'link', text, href: text, external: true })
      continue
    }

    if (TICKET.test(text)) {
      parts.push({ kind: 'ticket', text })
      continue
    }

    if (text.includes('/') && isWorkspaceDocumentPath(text)) {
      parts.push({ kind: 'link', text, href: pathHref('/docs', text) })
      continue
    }

    parts.push({ kind: 'text', text })
  }

  if (!parts.some((part) => part.kind !== 'text')) return null
  return parts
}

/**
 * Read the value of a field.
 *
 * The date is read first, then the tags, then the links. Everything else stays plain.
 */
export function classifyFrontmatterValue(key: string, value: unknown): FrontmatterValue {
  const date = parseDateValue(value)
  if (date !== null) return { kind: 'date', text: date, date }

  const tags = parseTagsValue(key, value)
  if (tags !== null) return { kind: 'tags', text: tags.join(', '), tags }

  const parts = parseLinkValue(value)
  if (parts !== null) return { kind: 'links', text: formatPlainValue(value), parts }

  return { kind: 'plain', text: formatPlainValue(value) }
}
