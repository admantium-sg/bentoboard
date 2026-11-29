import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

let workspace: string
let previousWorkspace: string | undefined
let readRoute: typeof import('../app/api/fs/read/route')
let writeRoute: typeof import('../app/api/fs/write/route')
let deleteRoute: typeof import('../app/api/fs/delete/route')
let ticketsRoute: typeof import('../app/api/kanban/tickets/route')
let phaseRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/phase/route')
let proxyModule: typeof import('../proxy')

function bodyRequest(url: string, method: 'POST' | 'DELETE', body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  previousWorkspace = process.env.BENTOBOARD_WORKSPACE_FOLDER
  process.env.BENTOBOARD_AUTH_USER = 'test-user'
  process.env.BENTOBOARD_AUTH_PASSWORD = 'test-password'
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bentoboard-api-'))
  process.env.BENTOBOARD_WORKSPACE_FOLDER = workspace

  readRoute = await import('../app/api/fs/read/route')
  writeRoute = await import('../app/api/fs/write/route')
  deleteRoute = await import('../app/api/fs/delete/route')
  ticketsRoute = await import('../app/api/kanban/tickets/route')
  phaseRoute = await import('../app/api/kanban/ticket/[project]/[id]/phase/route')
  proxyModule = await import('../proxy')
})

afterEach(() => {
  fs.rmSync(workspace, { recursive: true, force: true })
  fs.mkdirSync(workspace)
})

afterAll(() => {
  if (previousWorkspace === undefined) delete process.env.BENTOBOARD_WORKSPACE_FOLDER
  else process.env.BENTOBOARD_WORKSPACE_FOLDER = previousWorkspace
  fs.rmSync(workspace, { recursive: true, force: true })
})

describe('API boundaries', () => {
  it('rejects traversal in a file read', async () => {
    const outsideName = `${path.basename(workspace)}-outside.txt`
    fs.writeFileSync(path.join(path.dirname(workspace), outsideName), 'secret')
    try {
      const response = await readRoute.GET(
        new NextRequest(`http://localhost/api/fs/read?path=${encodeURIComponent(`../${outsideName}`)}`)
      )
      expect(response.status).toBe(400)
    } finally {
      fs.rmSync(path.join(path.dirname(workspace), outsideName), { force: true })
    }
  })

  it('rejects project traversal on list and create', async () => {
    const project = '../../etc'
    const list = await ticketsRoute.GET(new NextRequest(`http://localhost/api/kanban/tickets?project=${encodeURIComponent(project)}`))
    const create = await ticketsRoute.POST(bodyRequest('http://localhost/api/kanban/tickets', 'POST', { project, title: 'Bad' }))

    expect(list.status).toBe(400)
    expect(create.status).toBe(400)
  })

  it('refuses to delete the workspace root', async () => {
    const response = await deleteRoute.DELETE(bodyRequest('http://localhost/api/fs/delete', 'DELETE', { path: '.' }))
    expect(response.status).toBe(400)
    expect(fs.existsSync(workspace)).toBe(true)
  })

  it('returns 409 for the second stale-hash save', async () => {
    const initial = 'original'
    fs.writeFileSync(path.join(workspace, 'note.txt'), initial)
    const { sha256 } = await import('../lib/path-guard')
    const staleHash = sha256(initial)

    const first = await writeRoute.POST(bodyRequest('http://localhost/api/fs/write', 'POST', {
      path: 'note.txt',
      content: 'from tab A',
      expectedHash: staleHash,
    }))
    const second = await writeRoute.POST(bodyRequest('http://localhost/api/fs/write', 'POST', {
      path: 'note.txt',
      content: 'from tab B',
      expectedHash: staleHash,
    }))

    expect(first.status).toBe(200)
    expect(second.status).toBe(409)
    expect(fs.readFileSync(path.join(workspace, 'note.txt'), 'utf8')).toBe('from tab A')
  })

  it('does not reuse the id of a ticket without a slug', async () => {
    const backlog = path.join(workspace, 'kanban', 'demo', 'backlog')
    fs.mkdirSync(backlog, { recursive: true })
    fs.writeFileSync(path.join(backlog, 'DEMO-001.md'), '# DEMO-001 One')

    const response = await ticketsRoute.POST(bodyRequest('http://localhost/api/kanban/tickets', 'POST', {
      project: 'demo',
      title: 'Two',
    }))
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(body).toMatchObject({ ticket: { id: 'DEMO-002' } })
  })

  it('moves a ticket twice when both moves arrive together', async () => {
    const base = path.join(workspace, 'kanban', 'demo')
    fs.mkdirSync(path.join(base, 'backlog'), { recursive: true })
    fs.writeFileSync(path.join(base, 'backlog', 'DEMO-003-three.md'), '# DEMO-003 Three')
    const params = { params: Promise.resolve({ project: 'demo', id: 'DEMO-003' }) }

    const [first, second] = await Promise.all(['done', 'to-do'].map((phase) =>
      phaseRoute.POST(
        bodyRequest('http://localhost/api/kanban/ticket/demo/DEMO-003/phase', 'POST', { phase }),
        params
      )
    ))

    expect([first.status, second.status].sort()).toEqual([200, 200])
  })

  it('refuses a phase move onto an existing ticket', async () => {
    const base = path.join(workspace, 'kanban', 'demo')
    fs.mkdirSync(path.join(base, 'backlog'), { recursive: true })
    fs.mkdirSync(path.join(base, 'done'), { recursive: true })
    fs.writeFileSync(path.join(base, 'backlog', 'DEMO-001-one.md'), '# DEMO-001 One')
    fs.writeFileSync(path.join(base, 'done', 'DEMO-001-one.md'), 'do not replace')

    const response = await phaseRoute.POST(
      bodyRequest('http://localhost/api/kanban/ticket/demo/DEMO-001/phase', 'POST', { phase: 'done' }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-001' }) }
    )

    expect(response.status).toBe(409)
    expect(fs.readFileSync(path.join(base, 'done', 'DEMO-001-one.md'), 'utf8')).toBe('do not replace')
    expect(fs.existsSync(path.join(base, 'backlog', 'DEMO-001-one.md'))).toBe(true)
  })

  it('keeps the ticket file intact while moving it and escapes the note', async () => {
    const base = path.join(workspace, 'kanban', 'demo')
    fs.mkdirSync(path.join(base, 'backlog'), { recursive: true })
    fs.writeFileSync(
      path.join(base, 'backlog', 'DEMO-002-two.md'),
      '# DEMO-002 Two\n\n## Description\nkeep this\n'
    )

    const response = await phaseRoute.POST(
      bodyRequest('http://localhost/api/kanban/ticket/demo/DEMO-002/phase', 'POST', {
        phase: 'to-do',
        notes: 'a | b\nsecond line',
      }),
      { params: Promise.resolve({ project: 'demo', id: 'DEMO-002' }) }
    )

    expect(response.status).toBe(200)
    expect(fs.existsSync(path.join(base, 'backlog', 'DEMO-002-two.md'))).toBe(false)
    const moved = fs.readFileSync(path.join(base, 'to-do', 'DEMO-002-two.md'), 'utf8')
    expect(moved).toContain('keep this')
    expect(moved).toContain('| to-do |')
    expect(moved).toContain('a \\| b second line')
    expect(moved.split('## Description')).toHaveLength(2)
  })

  it('gives two tickets created at the same time different numbers', async () => {
    const [first, second] = await Promise.all([
      ticketsRoute.POST(bodyRequest('http://localhost/api/kanban/tickets', 'POST', { project: 'demo', title: 'One' })),
      ticketsRoute.POST(bodyRequest('http://localhost/api/kanban/tickets', 'POST', { project: 'demo', title: 'Two' })),
    ])

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    const firstId = (await first.json() as { ticket: { id: string } }).ticket.id
    const secondId = (await second.json() as { ticket: { id: string } }).ticket.id
    expect(firstId).not.toBe(secondId)
  })

  it('leaves files that are not tickets out of the ticket list', async () => {
    const base = path.join(workspace, 'kanban', 'demo')
    fs.mkdirSync(path.join(base, 'backlog'), { recursive: true })
    fs.writeFileSync(path.join(base, 'backlog', 'DEMO-003-three.md'), '# DEMO-003 Three')
    fs.writeFileSync(path.join(base, 'backlog', 'notes.md'), '# Just notes')

    const response = await ticketsRoute.GET(
      new NextRequest('http://localhost/api/kanban/tickets?project=demo')
    )

    expect(response.status).toBe(200)
    const body = await response.json() as { tickets: Array<{ id: string }> }
    expect(body.tickets.map((ticket) => ticket.id)).toEqual(['DEMO-003'])
  })

  it('prompts for Basic auth only when credentials are configured', async () => {
    const { proxy } = proxyModule
    process.env.BENTOBOARD_AUTH_USER = 'admin'
    process.env.BENTOBOARD_AUTH_PASSWORD = 'secret'
    try {
      const anonymous = proxy(new NextRequest('http://localhost/api/status'))
      expect(anonymous.status).toBe(401)
      expect(anonymous.headers.get('www-authenticate')).toContain('Basic')

      const authorized = proxy(new NextRequest('http://localhost/api/status', {
        headers: { authorization: `Basic ${btoa('admin:secret')}` },
      }))
      expect(authorized.status).toBe(200)
    } finally {
      delete process.env.BENTOBOARD_AUTH_USER
      delete process.env.BENTOBOARD_AUTH_PASSWORD
    }
  })
})
