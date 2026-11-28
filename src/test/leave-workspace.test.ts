import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitLabConfig } from '../lib/git/config'
import { setWorkspaceLookup } from '../lib/workspace-request'

let root: string
let localWorkspace: string
let cloneDir: string
let savedWorkspace: string | undefined
let scanRoute: typeof import('../app/api/leave-tracker/scan/route')

function apiRequest(): NextRequest {
  return new NextRequest('http://localhost/api/leave-tracker/scan', {
    method: 'POST',
    headers: { cookie: 'bb_session=token' },
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-leave-workspace-'))
  localWorkspace = path.join(root, 'local')
  cloneDir = path.join(root, 'clone')
  await mkdir(localWorkspace, { recursive: true })
  await mkdir(cloneDir, { recursive: true })
  await writeFile(path.join(localWorkspace, 'local-only.md'), '# Local\n')
  await writeFile(path.join(cloneDir, 'connected.md'), '# Connected\n')
  savedWorkspace = process.env.BENTOBOARD_WORKSPACE_FOLDER
  process.env.BENTOBOARD_WORKSPACE_FOLDER = localWorkspace
  scanRoute = await import('../app/api/leave-tracker/scan/route')
})

afterAll(async () => {
  if (savedWorkspace === undefined) delete process.env.BENTOBOARD_WORKSPACE_FOLDER
  else process.env.BENTOBOARD_WORKSPACE_FOLDER = savedWorkspace
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.clearAllMocks()
  const config: GitLabConfig = {
    kind: 'gitlab',
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    gitlabClientId: 'gitlab-client',
    gitlabClientSecret: 'gitlab-secret',
    gitlabUrl: 'https://gitlab.com',
    stateDir: path.join(root, 'state'),
    pushIntervalMs: 300000,
  }
  vi.mocked(loadConfig).mockReturnValue(config)
  setWorkspaceLookup({
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: cloneDir })),
  })
})

describe('leave tracker workspace', () => {
  it('scans the connected clone rather than the local fallback folder', async () => {
    const response = await scanRoute.POST(apiRequest())

    expect(response.status).toBe(200)
    const data: unknown = await response.json()
    expect(data).toMatchObject({ entries: [{ path: 'connected.md' }] })
    expect(JSON.stringify(data)).not.toContain('local-only.md')
  })
})
