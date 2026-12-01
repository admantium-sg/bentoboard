import { describe, expect, it } from 'vitest'
import { folderHref, folderLabel } from '../lib/workspace-links'

describe('folderHref', () => {
  it('opens the kanban folder at the boards view', () => {
    expect(folderHref('kanban')).toBe('/projects')
  })

  it('opens the other workspace folders at their own views', () => {
    expect(folderHref('inbox')).toBe('/inbox')
    expect(folderHref('research')).toBe('/research')
    expect(folderHref('skills')).toBe('/skills')
  })

  it('opens any other folder in the file browser', () => {
    expect(folderHref('notes')).toBe('/workspace/notes')
  })
})

describe('folderLabel', () => {
  it('calls the kanban folder Projects', () => {
    expect(folderLabel('kanban')).toBe('Projects')
    expect(folderLabel('in-progress')).toBe('In Progress')
  })
})
