import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'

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

    const dbPath = path.join(workspace, '.leave-db.jsonl')
    expect(fs.existsSync(dbPath)).toBe(true)
    expect(fs.readdirSync(workspace).filter((name) => name.endsWith('.tmp'))).toEqual([])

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

describe('create route size limit', () => {
  let workspace: string
  let createRoute: typeof import('../app/api/fs/create/route')

  beforeEach(async () => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-create-limit-'))
    process.env.BENTOBOARD_WORKSPACE_FOLDER = workspace
    process.env.BENTOBOARD_AUTH_USER = 'test-user'
    process.env.BENTOBOARD_AUTH_PASSWORD = 'test-password'
    createRoute = await import('../app/api/fs/create/route')
  })

  afterEach(() => {
    delete process.env.BENTOBOARD_WORKSPACE_FOLDER
    fs.rmSync(workspace, { recursive: true, force: true })
  })

  it('refuses content over the shared byte limit and writes nothing', async () => {
    const { MAX_FILE_SIZE } = await import('../lib/file-size')
    const request = new NextRequest('http://localhost/api/fs/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: 'big.md', content: 'a'.repeat(MAX_FILE_SIZE + 1) }),
    })

    const response = await createRoute.POST(request)

    expect(response.status).toBe(400)
    expect(fs.existsSync(path.join(workspace, 'big.md'))).toBe(false)
  })

  it('accepts content under the limit', async () => {
    const request = new NextRequest('http://localhost/api/fs/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: 'small.md', content: 'hello' }),
    })

    const response = await createRoute.POST(request)

    expect(response.status).toBe(200)
    expect(fs.readFileSync(path.join(workspace, 'small.md'), 'utf-8')).toBe('hello')
  })
})
