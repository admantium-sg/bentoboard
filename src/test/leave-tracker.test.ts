import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

vi.mock('server-only', () => ({}))

import { markDone, readEntries, scanWorkspace, upsertEntry, type LeaveEntry } from '../lib/leave-tracker'

describe('leave-tracker', () => {
  let workspace: string

  beforeEach(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bentoboard-leave-'))
    process.env.BENTOBOARD_WORKSPACE_FOLDER = workspace
  })

  afterEach(() => {
    delete process.env.BENTOBOARD_WORKSPACE_FOLDER
    fs.rmSync(workspace, { recursive: true, force: true })
  })

  it('keeps the latest change per path and preserves the original created_at', () => {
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
    upsertEntry(workspace, {
      path: 'first.md',
      status: 'done',
      md5: 'three',
      created_at: '2026-02-01T00:00:00.000Z',
    })

    const lines = fs.readFileSync(path.join(workspace, '.leave-db.jsonl'), 'utf-8').trim().split('\n')
    expect(lines).toHaveLength(2)

    const entries = readEntries(workspace)
    expect(entries.map((entry) => entry.path).sort()).toEqual(['first.md', 'second.md'])
    expect(entries.find((entry) => entry.path === 'first.md')?.status).toBe('done')
    expect(entries.find((entry) => entry.path === 'first.md')?.created_at).toBe('2026-01-01T00:00:00.000Z')
  })

  it('does not grow the database for repeated changes to one path', () => {
    for (let i = 0; i < 20; i++) {
      upsertEntry(workspace, {
        path: 'repeated.md',
        status: i % 2 === 0 ? 'open' : 'done',
        md5: `md5-${i}`,
        created_at: '2026-01-01T00:00:00.000Z',
      })
    }

    const lines = fs.readFileSync(path.join(workspace, '.leave-db.jsonl'), 'utf-8').trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(readEntries(workspace)).toEqual([{
      path: 'repeated.md',
      status: 'done',
      md5: 'md5-19',
      created_at: '2026-01-01T00:00:00.000Z',
    }])
  })

  it('reports a file that changed after it was marked done', () => {
    const filePath = path.join(workspace, 'note.md')
    fs.writeFileSync(filePath, '# Note')
    markDone(workspace, 'note.md')

    expect(scanWorkspace(workspace).find((item) => item.path === 'note.md')?.status).toBe('done')

    fs.writeFileSync(filePath, '# Note changed')
    fs.utimesSync(filePath, new Date(Date.now() + 5000), new Date(Date.now() + 5000))

    expect(scanWorkspace(workspace).find((item) => item.path === 'note.md')?.status).toBe('modified')
  })

  it('detects a same-size binary change that decodes to the same text', () => {
    const filePath = path.join(workspace, 'note.md')
    fs.writeFileSync(filePath, Buffer.from([0xff]))
    markDone(workspace, 'note.md')

    fs.writeFileSync(filePath, Buffer.from([0xfe]))
    const changedTime = new Date('2026-02-01T00:00:00.000Z')
    fs.utimesSync(filePath, changedTime, changedTime)

    expect(scanWorkspace(workspace).find((item) => item.path === 'note.md')?.status).toBe('modified')
  })

  it('detects a same-size change when the modification time is restored', () => {
    const filePath = path.join(workspace, 'note.md')
    const fixedTime = new Date('2026-01-01T00:00:00.000Z')
    fs.writeFileSync(filePath, 'a')
    fs.utimesSync(filePath, fixedTime, fixedTime)
    markDone(workspace, 'note.md')

    fs.writeFileSync(filePath, 'b')
    fs.utimesSync(filePath, fixedTime, fixedTime)

    expect(scanWorkspace(workspace).find((item) => item.path === 'note.md')?.status).toBe('modified')
  })

  it('keeps the stored hash when the file did not change', () => {
    const filePath = path.join(workspace, 'note.md')
    fs.writeFileSync(filePath, '# Note')
    markDone(workspace, 'note.md')
    const stored = readEntries(workspace).find((entry) => entry.path === 'note.md')

    scanWorkspace(workspace)

    expect(readEntries(workspace).find((entry) => entry.path === 'note.md')?.md5).toBe(stored?.md5)
    expect(readEntries(workspace).find((entry) => entry.path === 'note.md')?.status).toBe('done')
  })

  it('prunes deleted paths from the database while keeping created_at', () => {
    fs.writeFileSync(path.join(workspace, 'deleted.md'), '# Gone')
    fs.writeFileSync(path.join(workspace, 'kept.md'), '# Kept')
    markDone(workspace, 'deleted.md')
    const kept = markDone(workspace, 'kept.md')

    fs.unlinkSync(path.join(workspace, 'deleted.md'))
    scanWorkspace(workspace)

    const stored = readEntries(workspace)
    expect(stored.map((entry) => entry.path)).toEqual(['kept.md'])
    expect(stored.find((entry) => entry.path === 'kept.md')?.created_at).toBe(kept.created_at)
  })

  it('drops a deleted path from scan output', () => {
    const filePath = path.join(workspace, 'note.md')
    fs.writeFileSync(filePath, '# Note')
    const entry: LeaveEntry = {
      path: 'note.md',
      status: 'open',
      md5: 'hash',
      created_at: '2026-01-01T00:00:00.000Z',
    }
    upsertEntry(workspace, entry)

    expect(scanWorkspace(workspace).some((item) => item.path === 'note.md')).toBe(true)

    fs.unlinkSync(filePath)

    expect(scanWorkspace(workspace).some((item) => item.path === 'note.md')).toBe(false)
  })
})
