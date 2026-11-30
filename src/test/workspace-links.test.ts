import { describe, expect, it } from 'vitest'
import { folderHref } from '../lib/workspace-links'

describe('folderHref', () => {
  it('opens the kanban folder at the boards view', () => {
    expect(folderHref('kanban')).toBe('/projects')
  })

  it('opens the other workspace folders at their own views', () => {
    expect(folderHref('inbox')).toBe('/inbox')
    expect(folderHref('drafts')).toBe('/drafts')
    expect(folderHref('research')).toBe('/research')
  })

  it('opens any other folder in the file browser', () => {
    expect(folderHref('notes')).toBe('/workspace/notes')
  })
})
