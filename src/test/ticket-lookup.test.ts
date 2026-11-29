import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))
vi.mock('../lib/ticket-lookup', () => ({ findTicketFile: vi.fn() }))

const PROJECT = 'ai_agent_sandboxes'
const ID = 'DEMO-001'

let workspace: string
let previousWorkspace: string | undefined
let ticketPath: string
let lookup: typeof import('../lib/ticket-lookup')
let contentRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/content/route')
let phaseRoute: typeof import('../app/api/kanban/ticket/[project]/[id]/phase/route')

function request(url: string, body: unknown): NextRequest {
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
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'ticket-lookup-'))
  process.env.BENTOBOARD_WORKSPACE_FOLDER = workspace
  ticketPath = path.join(workspace, 'kanban', PROJECT, 'backlog', 'DEMO-001-one.md')
  fs.mkdirSync(path.dirname(ticketPath), { recursive: true })
  fs.writeFileSync(ticketPath, '# DEMO-001 One\n')
  lookup = await import('../lib/ticket-lookup')
  contentRoute = await import('../app/api/kanban/ticket/[project]/[id]/content/route')
  phaseRoute = await import('../app/api/kanban/ticket/[project]/[id]/phase/route')
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(lookup.findTicketFile).mockReturnValue({
    filePath: ticketPath,
    phase: 'backlog',
    project: PROJECT,
    id: ID,
  })
})

afterAll(() => {
  if (previousWorkspace === undefined) delete process.env.BENTOBOARD_WORKSPACE_FOLDER
  else process.env.BENTOBOARD_WORKSPACE_FOLDER = previousWorkspace
  fs.rmSync(workspace, { recursive: true, force: true })
})

describe('shared ticket lookup', () => {
  it('finds a ticket through the real module', async () => {
    const real = await vi.importActual<typeof import('../lib/ticket-lookup')>('../lib/ticket-lookup')

    expect(real.findTicketFile(workspace, PROJECT, ID)).toEqual({
      filePath: ticketPath,
      phase: 'backlog',
      project: PROJECT,
      id: ID,
    })
  })

  it('is used by both the content and phase routes', async () => {
    const params = { params: Promise.resolve({ project: PROJECT, id: ID }) }

    const content = await contentRoute.GET(
      new NextRequest(`http://localhost/api/kanban/ticket/${PROJECT}/${ID}/content`),
      params,
    )
    expect(content.status).toBe(200)
    expect(await content.json()).toMatchObject({ id: ID, content: '# DEMO-001 One\n' })

    const phase = await phaseRoute.POST(
      request(`http://localhost/api/kanban/ticket/${PROJECT}/${ID}/phase`, { phase: 'done' }),
      params,
    )
    expect(phase.status).toBe(200)
    expect(await phase.json()).toMatchObject({ id: ID, fromPhase: 'backlog', toPhase: 'done' })

    expect(lookup.findTicketFile).toHaveBeenCalledWith(workspace, PROJECT, ID)
    expect(lookup.findTicketFile).toHaveBeenCalledTimes(2)
  })
})
