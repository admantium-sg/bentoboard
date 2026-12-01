import { describe, expect, it } from 'vitest'
import { folderHref, folderLabel } from '../lib/workspace-links'

describe('folderHref', () => {
  it('opens the projects folder at the boards view', () => {
    expect(folderHref('projects')).toBe('/projects')
  })

  it('opens the other workspace folders in the file browser', () => {
    expect(folderHref('inbox')).toBe('/workspace/inbox')
    expect(folderHref('research')).toBe('/workspace/research')
    expect(folderHref('skills')).toBe('/workspace/skills')
  })

  it('opens any other folder in the file browser', () => {
    expect(folderHref('notes')).toBe('/workspace/notes')
  })
})

describe('folderLabel', () => {
  it('calls the projects folder Projects', () => {
    expect(folderLabel('projects')).toBe('Projects')
    expect(folderLabel('in-progress')).toBe('In Progress')
  })
})
