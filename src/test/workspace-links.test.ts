import { describe, expect, it } from 'vitest'
import { folderHref, folderLabel } from '../lib/workspace-links'

describe('folderHref', () => {
  it('opens the workspace folders inside the file explorer', () => {
    expect(folderHref('projects')).toBe('/file-explorer/projects')
    expect(folderHref('inbox')).toBe('/file-explorer/inbox')
    expect(folderHref('research')).toBe('/file-explorer/research')
    expect(folderHref('skills')).toBe('/file-explorer/skills')
  })

  it('opens any other folder in the file explorer', () => {
    expect(folderHref('notes')).toBe('/file-explorer/notes')
  })

  it('encodes the segments of the path', () => {
    expect(folderHref('my notes')).toBe('/file-explorer/my%20notes')
    expect(folderHref('a/b')).toBe('/file-explorer/a/b')
  })
})

describe('folderLabel', () => {
  it('calls the projects folder Projects', () => {
    expect(folderLabel('projects')).toBe('Projects')
    expect(folderLabel('in-progress')).toBe('In Progress')
  })
})
