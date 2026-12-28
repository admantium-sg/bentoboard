
import { isDocumentPath } from './document-scope'
import { pathHref } from './path-href'

export type FrontmatterValueKind = 'plain' | 'date' | 'links' | 'tags'

export interface FrontmatterPart {
  kind: 'link' | 'ticket' | 'text'
  text: string
  href?: string
  external?: boolean
}

export interface FrontmatterValue {
  kind: FrontmatterValueKind
  text: string
  date?: string
  tags?: string[]
  parts?: FrontmatterPart[]
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?(?:Z|[+-]\d{2}:?\d{2})?$/

const TICKET = /^[A-Z][A-Z0-9]{1,9}-\d+$/

const URL = /^https?:\/\/\S+$/i

const TAG_KEYS = ['tags', 'tag', 'keywords', 'labels']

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

export function parseDateValue(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const match = DATE.exec(value.trim())
  if (match === null) return null

  const [, year, month, day, hour, minute, second] = match
  if (hour === undefined) return `${year}-${month}-${day}`
  const time = second === undefined ? `${hour}:${minute}` : `${hour}:${minute}:${second}`
  return `${year}-${month}-${day} ${time}`
}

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

  if (!isTagKey && !tokens.every((token) => token.startsWith('#'))) return null

  const tags = tokens.map((token) => token.replace(/^#/, '')).filter((token) => token !== '')
  if (tags.length === 0) return null
  if (!isTagKey && !value.trim().startsWith('#')) return null
  return tags
}

export function isWorkspaceDocumentPath(path: string): boolean {
  if (path.includes('\0')) return false
  if (path.startsWith('/')) return false
  return isDocumentPath(path)
}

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

export function classifyFrontmatterValue(key: string, value: unknown): FrontmatterValue {
  const date = parseDateValue(value)
  if (date !== null) return { kind: 'date', text: date, date }

  const tags = parseTagsValue(key, value)
  if (tags !== null) return { kind: 'tags', text: tags.join(', '), tags }

  const parts = parseLinkValue(value)
  if (parts !== null) return { kind: 'links', text: formatPlainValue(value), parts }

  return { kind: 'plain', text: formatPlainValue(value) }
}
