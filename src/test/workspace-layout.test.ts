import { describe, expect, it } from 'vitest'

import {
  BOARD_ROOT,
  INBOX_ROOT,
  LEGACY_BOARD_ROOT,
  LEGACY_ROOTS,
  LEAVE_DB_FILE,
  RESEARCH_ROOT,
  SKILLS_ROOT,
  WORKSPACE_DIR,
  WORKSPACE_FOLDER_NAMES,
  WORKSPACE_ROOTS,
  categoryOfPath,
} from '../lib/board'

describe('the layout of the workspace', () => {
  it('puts the four folders into the folder of the app', () => {
    expect(WORKSPACE_DIR).toBe('bentoboard')
    expect(WORKSPACE_ROOTS).toEqual([BOARD_ROOT, RESEARCH_ROOT, INBOX_ROOT, SKILLS_ROOT])
    for (const root of WORKSPACE_ROOTS) {
      expect(root.startsWith(`${WORKSPACE_DIR}/`)).toBe(true)
    }
  })

  it('names the folders of the workspace', () => {
    expect(WORKSPACE_FOLDER_NAMES).toEqual(['projects', 'research', 'inbox', 'skills'])
    expect(BOARD_ROOT).toBe('bentoboard/projects')
    expect(RESEARCH_ROOT).toBe('bentoboard/research')
    expect(INBOX_ROOT).toBe('bentoboard/inbox')
    expect(SKILLS_ROOT).toBe('bentoboard/skills')
  })

  it('keeps the folders of the old layout in the root of the repository', () => {
    expect(LEGACY_ROOTS).toEqual(['projects', 'research', 'inbox', 'skills'])
    expect(LEGACY_BOARD_ROOT).toBe('projects')
    for (const root of LEGACY_ROOTS) {
      expect(root.includes('/')).toBe(false)
    }
  })

  it('keeps the database of the leave tracker in the folder of the app', () => {
    expect(LEAVE_DB_FILE).toBe('bentoboard/.leave-db.jsonl')
  })
})

describe('the category of a document', () => {
  it('is the folder under the folder of the app', () => {
    expect(categoryOfPath('bentoboard/research/topic/paper.md')).toBe('research')
    expect(categoryOfPath('bentoboard/projects/demo/backlog/T-1.md')).toBe('projects')
    expect(categoryOfPath('bentoboard/inbox/idea.md')).toBe('inbox')
    expect(categoryOfPath('bentoboard/skills/code-brainstorm/SKILL.md')).toBe('skills')
  })

  it('is the first folder of a document of the user', () => {
    expect(categoryOfPath('notes/idea.md')).toBe('notes')
    expect(categoryOfPath('readme.md')).toBe('readme.md')
  })
})
