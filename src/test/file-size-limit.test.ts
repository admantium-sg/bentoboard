import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

const LIMIT = 5 * 1024 * 1024
const MULTIBYTE = 'é'.repeat(3 * 1024 * 1024 + 1)

let workspace: string
let previousWorkspace: string | undefined
let writeRoute: typeof import('../app/api/fs/write/route')
let readRoute: typeof import('../app/api/fs/read/route')
let docsRoute: typeof import('../app/api/docs/[...path]/route')
let contentRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/content/route')

function jsonRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  previousWorkspace = process.env.BENTOBOARD_WORKSPACE_FOLDER
  process.env.BENTOBOARD_AUTH_USER = 'test-user'
  process.env.BENTOBOARD_AUTH_PASSWORD = 'test-password'
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'file-size-'))
  process.env.BENTOBOARD_WORKSPACE_FOLDER = workspace
  writeRoute = await import('../app/api/fs/write/route')
  readRoute = await import('../app/api/fs/read/route')
  docsRoute = await import('../app/api/docs/[...path]/route')
  contentRoute = await import('../app/api/kanban/ticket/[project]/[id]/content/route')
})

beforeEach(() => {
  for (const entry of fs.readdirSync(workspace)) fs.rmSync(path.join(workspace, entry), { recursive: true, force: true })
})

afterAll(() => {
  if (previousWorkspace === undefined) delete process.env.BENTOBOARD_WORKSPACE_FOLDER
  else process.env.BENTOBOARD_WORKSPACE_FOLDER = previousWorkspace
  fs.rmSync(workspace, { recursive: true, force: true })
})

describe('file size limit', () => {
  it('rejects writes whose UTF-8 bytes exceed the limit even when characters do not', async () => {
    expect(MULTIBYTE.length).toBeLessThan(LIMIT)
    expect(Buffer.byteLength(MULTIBYTE, 'utf8')).toBeGreaterThan(LIMIT)

    const response = await writeRoute.POST(jsonRequest('http://localhost/api/fs/write', {
      path: 'large.md',
      content: MULTIBYTE,
      expectedHash: createHash('sha256').update('', 'utf8').digest('hex'),
    }))

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'Content too large', maxSize: LIMIT })
    expect(fs.existsSync(path.join(workspace, 'large.md'))).toBe(false)
  })

  it('rejects reads of files over the same limit', async () => {
    fs.writeFileSync(path.join(workspace, 'large.md'), 'x'.repeat(LIMIT + 1))

    const response = await readRoute.GET(new NextRequest(`http://localhost/api/fs/read?path=${encodeURIComponent('large.md')}`))

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'File too large', maxSize: LIMIT })
  })

  it('checks the size of an oversized document before reading its content', async () => {
    const target = path.join(workspace, 'oversized.md')
    fs.writeFileSync(target, MULTIBYTE)
    const readSpy = vi.spyOn(fs, 'readFileSync')

    try {
      const response = await docsRoute.GET(new NextRequest('http://localhost/api/docs/oversized.md'), {
        params: Promise.resolve({ path: ['oversized.md'] }),
      })
      expect(response.status).toBe(400)
      expect(readSpy).not.toHaveBeenCalledWith(target, 'utf-8')
    } finally {
      readSpy.mockRestore()
    }
  })

  it('applies the limit to ticket content writes', async () => {
    const ticketDir = path.join(workspace, 'kanban', 'demo', 'backlog')
    fs.mkdirSync(ticketDir, { recursive: true })
    const initial = '# Big ticket\n'
    fs.writeFileSync(path.join(ticketDir, 'DEMO-001-big.md'), initial)
    const hash = createHash('sha256').update(initial, 'utf8').digest('hex')

    const response = await contentRoute.POST(
      jsonRequest('http://localhost/api/kanban/ticket/demo/DEMO-001/content', {
        content: MULTIBYTE,
        expectedHash: hash,
      }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'Content too large', maxSize: LIMIT })
    expect(fs.readFileSync(path.join(ticketDir, 'DEMO-001-big.md'), 'utf8')).toBe(initial)
  })

  it('applies the limit to document reads and writes', async () => {
    fs.writeFileSync(path.join(workspace, 'oversized.md'), MULTIBYTE)
    const params = { params: Promise.resolve({ path: ['oversized.md'] }) }

    const get = await docsRoute.GET(new NextRequest('http://localhost/api/docs/oversized.md'), params)
    expect(get.status).toBe(400)
    expect(await get.json()).toMatchObject({ error: 'File too large', maxSize: LIMIT })

    const post = await docsRoute.POST(jsonRequest('http://localhost/api/docs/oversized.md', { content: MULTIBYTE }), params)
    expect(post.status).toBe(400)
    expect(await post.json()).toMatchObject({ error: 'Content too large', maxSize: LIMIT })
  })
})
