import { describe, expect, it } from 'vitest'

import { DOCUMENT_ROOTS, isDocumentPath } from '../lib/document-scope'

describe('the scope of the document browser', () => {
  it('holds the four folders of the workspace', () => {
    expect(DOCUMENT_ROOTS).toEqual([
      'bentoboard/projects',
      'bentoboard/research',
      'bentoboard/inbox',
      'bentoboard/skills',
    ])
  })

  it('accepts a document of the workspace', () => {
    expect(isDocumentPath('bentoboard/research/topic/paper.md')).toBe(true)
    expect(isDocumentPath('bentoboard/inbox/idea.md')).toBe(true)
    expect(isDocumentPath('bentoboard/skills/code-brainstorm/SKILL.md')).toBe(true)
    expect(isDocumentPath('bentoboard/projects/demo/backlog/DEMO-001-one.md')).toBe(true)
  })

  it('refuses a file of the user', () => {
    expect(isDocumentPath('README.md')).toBe(false)
    expect(isDocumentPath('note.md')).toBe(false)
    expect(isDocumentPath('src/lib/board.ts')).toBe(false)
    expect(isDocumentPath('docs/readme.md')).toBe(false)
  })

  it('refuses a file that climbs out of the workspace', () => {
    expect(isDocumentPath('bentoboard/research/../../note.md')).toBe(false)
    expect(isDocumentPath('bentoboard/../note.md')).toBe(false)
    expect(isDocumentPath('/bentoboard/research/note.md')).toBe(false)
    expect(isDocumentPath('')).toBe(false)
  })

  it('refuses a folder that only looks like the workspace', () => {
    expect(isDocumentPath('bentoboard')).toBe(false)
    expect(isDocumentPath('bentoboardx/research/note.md')).toBe(false)
  })
})
