import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

vi.mock('server-only', () => ({}))

describe('leave tracker database durability', () => {
  let workspace: string

  beforeEach(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-leave-durable-'))
  })

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true })
  })

  it('writes the database through a temporary file and leaves no temp files behind', async () => {
    const { upsertEntry } = await import('../lib/leave-tracker')

    upsertEntry(workspace, {
      path: 'note.md',
      status: 'open',
      md5: 'one',
      created_at: '2026-01-01T00:00:00.000Z',
    })

    const dbPath = path.join(workspace, 'bentoboard', '.leave-db.jsonl')
    expect(fs.existsSync(dbPath)).toBe(true)
    expect(fs.readdirSync(path.dirname(dbPath)).filter((name) => name.endsWith('.tmp'))).toEqual([])

    const contents = fs.readFileSync(dbPath, 'utf-8')
    expect(contents.trim().split('\n')).toHaveLength(1)
  })

  it('keeps earlier entries when a later entry is added', async () => {
    const { readEntries, upsertEntry } = await import('../lib/leave-tracker')

    upsertEntry(workspace, {
      path: 'first.md',
      status: 'open',
      md5: 'one',
      created_at: '2026-01-01T00:00:00.000Z',
    })
    upsertEntry(workspace, {
      path: 'second.md',
      status: 'open',
      md5: 'two',
      created_at: '2026-01-02T00:00:00.000Z',
    })

    expect(readEntries(workspace).map((entry) => entry.path).sort()).toEqual([
      'first.md',
      'second.md',
    ])
  })
})
