import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

let workspace: string
let previousWorkspace: string | undefined
let createRoute: typeof import('../app/api/fs/create/route')

function post(body: unknown): Promise<Response> {
  return createRoute.POST(new NextRequest('http://localhost/api/fs/create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

beforeAll(async () => {
  previousWorkspace = process.env.BENTOBOARD_WORKSPACE_FOLDER
  process.env.BENTOBOARD_AUTH_USER = 'test-user'
  process.env.BENTOBOARD_AUTH_PASSWORD = 'test-password'
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-create-'))
  process.env.BENTOBOARD_WORKSPACE_FOLDER = workspace
  createRoute = await import('../app/api/fs/create/route')
})

beforeEach(() => {
  for (const entry of fs.readdirSync(workspace)) fs.rmSync(path.join(workspace, entry), { recursive: true, force: true })
})

afterAll(() => {
  if (previousWorkspace === undefined) delete process.env.BENTOBOARD_WORKSPACE_FOLDER
  else process.env.BENTOBOARD_WORKSPACE_FOLDER = previousWorkspace
  fs.rmSync(workspace, { recursive: true, force: true })
})

describe('create route', () => {
  it('ignores an unused extension field and keeps the response shape', async () => {
    const response = await post({ path: 'note.md', content: '# Note', extension: 42 })

    expect(response.status).toBe(200)
    const data: unknown = await response.json()
    expect(data).toMatchObject({ success: true, path: 'note.md' })
    expect(Object.keys(data as object).sort()).toEqual(['modifiedAt', 'path', 'success'])
    expect(fs.readFileSync(path.join(workspace, 'note.md'), 'utf8')).toBe('# Note')
  })
})
