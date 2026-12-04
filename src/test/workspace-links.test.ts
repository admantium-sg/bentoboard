import { describe, expect, it } from 'vitest'
import { folderHref, folderLabel } from '../lib/workspace-links'

describe('folderHref', () => {
  it('opens the projects folder at the boards view', () => {
    expect(folderHref('projects')).toBe('/projects')
  })

  it('opens the other workspace folders at their own views', () => {
    expect(folderHref('inbox')).toBe('/inbox')
    expect(folderHref('research')).toBe('/research')
    expect(folderHref('skills')).toBe('/skills')
  })

  it('opens any other folder in the file explorer', () => {
    expect(folderHref('notes')).toBe('/file-explorer/notes')
  })
})

describe('folderLabel', () => {
  it('calls the projects folder Projects', () => {
    expect(folderLabel('projects')).toBe('Projects')
    expect(folderLabel('in-progress')).toBe('In Progress')
  })
})
