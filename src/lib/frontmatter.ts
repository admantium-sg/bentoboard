import { parse as parseYaml, parseDocument, type Document } from 'yaml'


export interface FrontmatterField {
  key: string
  value: unknown
}

export interface Frontmatter {
  fields: FrontmatterField[] | null
  body: string
  raw: string | null
  error: string | null
}

const OPENING_FENCE = /^---[ \t]*\r?\n/
const CLOSING_FENCE = /^---[ \t]*(?:\r?\n|$)/m

export interface FrontmatterBlock {
  head: string
  lines: string[]
  tail: string
}

export function frontmatterBlock(content: string): FrontmatterBlock | null {
  const opening = OPENING_FENCE.exec(content)
  if (opening === null) return null

  const rest = content.slice(opening[0].length)
  const closing = CLOSING_FENCE.exec(rest)
  if (closing === null) return null

  const raw = rest.slice(0, closing.index).replace(/\r?\n$/, '')
  return {
    head: content.slice(0, opening[0].length),
    lines: raw === '' ? [] : raw.split('\n'),
    tail: rest.slice(closing.index),
  }
}

export function splitFrontmatter(content: string): Frontmatter {
  const opening = OPENING_FENCE.exec(content)
  if (opening === null) {
    return { fields: null, body: content, raw: null, error: null }
  }

  const rest = content.slice(opening[0].length)
  const closing = CLOSING_FENCE.exec(rest)
  if (closing === null) {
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
    return { fields: [], body, raw: null, error: null }
  }

  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { fields: null, body, raw, error: 'The frontmatter is not a list of fields' }
  }

  const fields = Object.entries(parsed as Record<string, unknown>).map(([key, value]) => ({ key, value }))
  return { fields, body, raw: null, error: null }
}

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

function parseYamlDocument(raw: string): Document | null {
  try {
    const document = parseDocument(raw)
    if (document.errors.length > 0) return null
    return document
  } catch {
    return null
  }
}

export function frontmatterTitle(fields: FrontmatterField[] | null, fallback: string): string {
  if (fields === null) return fallback

  for (const key of ['name', 'title']) {
    const field = fields.find((candidate) => candidate.key === key)
    if (field === undefined) continue
    if (typeof field.value === 'string' && field.value.trim() !== '') return field.value.trim()
  }

  return fallback
}
