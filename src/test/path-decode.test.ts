import { describe, expect, it } from 'vitest'

import {
  decodePathSegment,
  decodeRoutePath,
  encodePathSegments,
  pathFromRoute,
} from '@/lib/path-decode'

describe('the paths of the routes', () => {
  it('decodes a segment once', () => {
    expect(decodePathSegment('Agent%20Tools.md')).toBe('Agent Tools.md')
    expect(decodePathSegment('what%3Fwhy%23note.md')).toBe('what?why#note.md')
  })

  it('keeps a malformed escape as it is', () => {
    expect(decodePathSegment('100%.md')).toBe('100%.md')
  })

  it('decodes every segment of a path', () => {
    expect(decodeRoutePath('inbox/Agent%20Tools.md')).toBe('inbox/Agent Tools.md')
  })

  it('takes the path of a file from the pathname of the route', () => {
    expect(pathFromRoute('/docs/inbox/Agent%20Tools.md', '/docs')).toBe('inbox/Agent Tools.md')
    expect(pathFromRoute('/file-explorer/inbox', '/file-explorer')).toBe('inbox')
    expect(pathFromRoute('/file-explorer', '/file-explorer')).toBe('')
    expect(pathFromRoute('/docs', '/docs')).toBe('')
    expect(pathFromRoute(null, '/docs')).toBe('')
  })

  it('encodes a path for the URL: one level per segment', () => {
    expect(encodePathSegments('inbox/Agent Tools.md')).toBe('inbox/Agent%20Tools.md')
    expect(encodePathSegments('research/what?why#note.md')).toBe('research/what%3Fwhy%23note.md')
  })

  it('decodes and encodes back to the same path', () => {
    const path = 'inbox/Agent Tools.md'
    expect(decodeRoutePath(encodePathSegments(path))).toBe(path)
  })
})
