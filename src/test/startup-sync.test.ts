import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadConfig: vi.fn(),
  getConnection: vi.fn(),
  syncConnection: vi.fn(),
}))

vi.mock('../lib/git/config', () => ({ loadConfig: mocks.loadConfig }))
vi.mock('../lib/git/sync', () => ({ syncConnection: mocks.syncConnection }))
vi.mock('../lib/auth/session-store', () => ({
  AuthStore: class {
    getConnection = mocks.getConnection
  },
}))

import { register } from '../instrumentation'
import type { ConnectionRecord } from '../lib/auth/session-store'

const connection: ConnectionRecord = {
  gitlabProjectId: 42,
  projectPath: 'alice/site',
  defaultBranch: 'main',
  repoPath: '/tmp/state/users/alice/repo',
  gitlabToken: 'token',
}

let stateDir: string

beforeEach(async () => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  Reflect.deleteProperty(globalThis, '__bentoboardPushLoopStarted')
  stateDir = await mkdtemp(path.join(tmpdir(), 'bentoboard-startup-sync-'))
  await mkdir(path.join(stateDir, 'users', 'alice'), { recursive: true })
  mocks.loadConfig.mockReturnValue({
    kind: 'gitlab',
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    gitlabClientId: 'gitlab-client',
    gitlabClientSecret: 'gitlab-secret',
    gitlabUrl: 'https://gitlab.com',
    stateDir,
    pushIntervalMs: 300000,
  })
  mocks.getConnection.mockResolvedValue(connection)
  mocks.syncConnection.mockResolvedValue({ lastResult: 'ok' })
})

afterEach(async () => {
  vi.clearAllTimers()
  vi.useRealTimers()
  await rm(stateDir, { recursive: true, force: true })
})

describe('startup reconciliation', () => {
  it('syncs connected users before arming the push timer', async () => {
    await register()

    expect(mocks.syncConnection).toHaveBeenCalledTimes(1)
    expect(mocks.syncConnection).toHaveBeenCalledWith(connection)
  })

  it('arms the push timer while the boot sync is still running', async () => {
    let releaseBootSync = () => {}
    mocks.syncConnection.mockImplementationOnce(() => new Promise((resolve) => {
      releaseBootSync = () => resolve({ lastResult: 'ok' })
    }))

    const registering = register()
    try {
      await vi.waitFor(() => expect(mocks.syncConnection).toHaveBeenCalledTimes(1))
      vi.advanceTimersByTime(300000)
      await vi.waitFor(() => expect(mocks.syncConnection).toHaveBeenCalledTimes(2))
    } finally {
      releaseBootSync()
      await registering
    }
  })
})
