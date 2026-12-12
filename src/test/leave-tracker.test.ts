import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

vi.mock('server-only', () => ({}))

import { markDone, readEntries, scanWorkspace, upsertEntry, type LeaveEntry } from '../lib/leave-tracker'

const execFileAsync = promisify(execFile)

async function git(args: string[], cwd: string): Promise<void> {
  await execFileAsync('git', args, { cwd })
}

describe('leave-tracker', () => {
  let workspace: string

  beforeEach(async () => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bentoboard-leave-'))
    await git(['init', '-q', '.'], workspace)
    await git(['config', 'user.email', 'test@example.com'], workspace)
    await git(['config', 'user.name', 'Test'], workspace)
  })

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true })
  })

  async function commitAll(): Promise<void> {
    await git(['add', '-A'], workspace)
    await git(['commit', '-q', '-m', 'change'], workspace)
  }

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

    const lines = fs.readFileSync(path.join(workspace, 'bentoboard', '.leave-db.jsonl'), 'utf-8').trim().split('\n')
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

    const lines = fs.readFileSync(path.join(workspace, 'bentoboard', '.leave-db.jsonl'), 'utf-8').trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(readEntries(workspace)).toEqual([{
      path: 'repeated.md',
      status: 'done',
      md5: 'md5-19',
      created_at: '2026-01-01T00:00:00.000Z',
    }])
  })

  it('reports a file that changed after it was marked done', async () => {
    fs.writeFileSync(path.join(workspace, 'note.md'), '---\nstatus: done\n---\n\n# Note')
    await commitAll()
    await markDone(workspace, 'note.md')

    expect((await scanWorkspace(workspace)).find((item) => item.path === 'note.md')?.status).toBe('done')

    fs.writeFileSync(path.join(workspace, 'note.md'), '---\nstatus: done\n---\n\n# Note changed')
    await commitAll()

    expect((await scanWorkspace(workspace)).find((item) => item.path === 'note.md')?.status).toBe('modified')
  })

  it('reports a file whose marker is gone as open', async () => {
    fs.writeFileSync(path.join(workspace, 'note.md'), '---\nstatus: done\n---\n\n# Note')
    await commitAll()
    await markDone(workspace, 'note.md')

    // The edit dropped the marker: the file is open again.
    fs.writeFileSync(path.join(workspace, 'note.md'), '# Note without a marker')
    await commitAll()

    expect((await scanWorkspace(workspace)).find((item) => item.path === 'note.md')?.status).toBe('open')
  })

  it('detects a same-size binary change that decodes to the same text', async () => {
    fs.writeFileSync(path.join(workspace, 'note.md'), Buffer.from([0xff]))
    await commitAll()
    await markDone(workspace, 'note.md')
    const before = readEntries(workspace).find((entry) => entry.path === 'note.md')?.md5

    fs.writeFileSync(path.join(workspace, 'note.md'), Buffer.from([0xfe]))
    await commitAll()

    const scanned = await scanWorkspace(workspace)
    // The change is seen: the hash of the file is a different one.
    expect(scanned.find((item) => item.path === 'note.md')?.md5).not.toBe(before)
    // A binary file carries no marker, so it is open.
    expect(scanned.find((item) => item.path === 'note.md')?.status).toBe('open')
  })

  it('detects a same-size change', async () => {
    fs.writeFileSync(path.join(workspace, 'note.md'), '---\nstatus: done\n---\n\na')
    await commitAll()
    await markDone(workspace, 'note.md')

    fs.writeFileSync(path.join(workspace, 'note.md'), '---\nstatus: done\n---\n\nb')
    await commitAll()

    expect((await scanWorkspace(workspace)).find((item) => item.path === 'note.md')?.status).toBe('modified')
  })

  it('keeps the stored hash when the file did not change', async () => {
    fs.writeFileSync(path.join(workspace, 'note.md'), '---\nstatus: done\n---\n\n# Note')
    await commitAll()
    await markDone(workspace, 'note.md')
    const stored = readEntries(workspace).find((entry) => entry.path === 'note.md')

    await scanWorkspace(workspace)

    expect(readEntries(workspace).find((entry) => entry.path === 'note.md')?.md5).toBe(stored?.md5)
    expect(readEntries(workspace).find((entry) => entry.path === 'note.md')?.status).toBe('done')
  })

  it('ignores files that are not committed', async () => {
    fs.writeFileSync(path.join(workspace, 'note.md'), '# Note')
    await commitAll()
    fs.writeFileSync(path.join(workspace, 'loose.md'), '# Loose')

    const paths = (await scanWorkspace(workspace)).map((item) => item.path)
    expect(paths).toContain('note.md')
    expect(paths).not.toContain('loose.md')
  })

  it('prunes deleted paths from the database while keeping created_at', async () => {
    fs.writeFileSync(path.join(workspace, 'deleted.md'), '# Gone')
    fs.writeFileSync(path.join(workspace, 'kept.md'), '# Kept')
    await commitAll()
    await markDone(workspace, 'deleted.md')
    const kept = await markDone(workspace, 'kept.md')

    fs.unlinkSync(path.join(workspace, 'deleted.md'))
    await commitAll()
    await scanWorkspace(workspace)

    const stored = readEntries(workspace)
    expect(stored.map((entry) => entry.path)).toEqual(['kept.md'])
    expect(stored.find((entry) => entry.path === 'kept.md')?.created_at).toBe(kept.created_at)
  })

  it('drops a deleted path from scan output', async () => {
    fs.writeFileSync(path.join(workspace, 'note.md'), '# Note')
    await commitAll()
    const entry: LeaveEntry = {
      path: 'note.md',
      status: 'open',
      md5: 'hash',
      created_at: '2026-01-01T00:00:00.000Z',
    }
    upsertEntry(workspace, entry)

    expect((await scanWorkspace(workspace)).some((item) => item.path === 'note.md')).toBe(true)

    fs.unlinkSync(path.join(workspace, 'note.md'))
    await commitAll()

    expect((await scanWorkspace(workspace)).some((item) => item.path === 'note.md')).toBe(false)
  })
})
