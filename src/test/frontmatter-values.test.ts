import { describe, expect, it } from 'vitest'

import {
  classifyFrontmatterValue,
  formatPlainValue,
  parseDateValue,
  parseLinkValue,
  parseTagsValue,
} from '../lib/frontmatter-values'

const EMOJI_METADATA = { openclaw: { emoji: 'brain' } }

describe('the values of a frontmatter field', () => {
  it('reads a date without shifting it into another day', () => {
    expect(parseDateValue('2026-01-24')).toBe('2026-01-24')
    expect(parseDateValue('2026-01-24 10:22:03')).toBe('2026-01-24 10:22:03')
    expect(parseDateValue('2026-01-24T10:22:03Z')).toBe('2026-01-24 10:22:03')
  })

  it('does not read a value that is not a date as a date', () => {
    expect(parseDateValue('not a date')).toBeNull()
    expect(parseDateValue('2026-1-4')).toBeNull()
    expect(parseDateValue(42)).toBeNull()
  })

  it('reads the tags of a string of tags', () => {
    expect(parseTagsValue('tags', '#ai #code #architecture')).toEqual(['ai', 'code', 'architecture'])
  })

  it('reads the tags of a list and of a comma separated list', () => {
    expect(parseTagsValue('tags', ['#ai', '#code'])).toEqual(['ai', 'code'])
    expect(parseTagsValue('tags', 'ai, code')).toEqual(['ai', 'code'])
  })

  it('reads the tags of a field that says so with a hash', () => {
    expect(parseTagsValue('labels', '#ai #code')).toEqual(['ai', 'code'])
  })

  it('does not read a word as a tag', () => {
    expect(parseTagsValue('description', 'Brainstorm new features for git projects.')).toBeNull()
  })

  it('reads a url as a link that leaves the app', () => {
    const url = 'https://chadfowler.com/regenerative-software/3md5ftetaes2e/'
    const parts = parseLinkValue(url)
    expect(parts).toEqual([{ kind: 'link', text: url, href: url, external: true }])
  })

  it('reads a path inside the workspace as a link to the document', () => {
    const parts = parseLinkValue('bentoboard/inbox/the-deletion-test.md')
    expect(parts?.[0].href).toBe('/docs/bentoboard/inbox/the-deletion-test.md')
    expect(parts?.[0].external).toBeUndefined()
  })

  it('does not offer a path outside the workspace as a link', () => {
    expect(parseLinkValue('../../etc/passwd')).toBeNull()
    expect(parseLinkValue('src/lib/frontmatter.ts')).toBeNull()
  })

  it('reads a list of urls as a list of links', () => {
    const parts = parseLinkValue(['https://example.de/a', 'https://example.de/b'])
    expect(parts?.filter((part) => part.kind === 'link')).toHaveLength(2)
  })

  it('reads a ticket reference as a reference', () => {
    const parts = parseLinkValue('BENTO-111')
    expect(parts?.[0]).toEqual({ kind: 'ticket', text: 'BENTO-111' })
  })

  it('keeps the value of every other field', () => {
    expect(formatPlainValue('code-brainstorm')).toBe('code-brainstorm')
    expect(formatPlainValue(EMOJI_METADATA)).toBe('{"openclaw":{"emoji":"brain"}}')
  })

  it('classifies the fields of a frontmatter', () => {
    expect(classifyFrontmatterValue('date', '2026-01-24').kind).toBe('date')
    expect(classifyFrontmatterValue('tags', '#ai #code').kind).toBe('tags')
    expect(classifyFrontmatterValue('source', 'https://example.de/a').kind).toBe('links')
    expect(classifyFrontmatterValue('name', 'code-brainstorm').kind).toBe('plain')
    expect(classifyFrontmatterValue('metadata', EMOJI_METADATA).kind).toBe('plain')
  })
})
