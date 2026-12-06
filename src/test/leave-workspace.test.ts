import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import { setWorkspaceLookup } from '../lib/workspace-request'

const execFileAsync = promisify(execFile)

let root: string
let cloneDir: string
let scanRoute: typeof import('../app/api/leave-tracker/scan/route')

function apiRequest(): NextRequest {
  return new NextRequest('http://localhost/api/leave-tracker/scan', {
    method: 'POST',
    headers: { cookie: 'bb_session=token' },
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-leave-workspace-'))
  cloneDir = path.join(root, 'clone')
  await mkdir(cloneDir, { recursive: true })
  await writeFile(path.join(cloneDir, 'connected.md'), '# Connected\n')
  await execFileAsync('git', ['init', '-q', '.'], { cwd: cloneDir })
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: cloneDir })
  await execFileAsync('git', ['config', 'user.name', 'Test'], { cwd: cloneDir })
  await execFileAsync('git', ['add', '-A'], { cwd: cloneDir })
  await execFileAsync('git', ['commit', '-q', '-m', 'init'], { cwd: cloneDir })
  scanRoute = await import('../app/api/leave-tracker/scan/route')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.clearAllMocks()
  const config: GitHubConfig = {
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    stateDir: path.join(root, 'state'),
    pushIntervalMs: 300000,
  }
  vi.mocked(loadConfig).mockReturnValue(config)
  setWorkspaceLookup({
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: cloneDir, githubToken: 'gh-token' })),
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
