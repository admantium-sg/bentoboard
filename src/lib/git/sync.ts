import path from 'node:path'

import type { ConnectionRecord } from '../auth/session-store'
import { runSerialized } from './queue'
import {
  commitPaths,
  fetchBranch,
  makeGitEnv,
  pushBranch,
  rebaseOnto,
  runGit,
  type GitRepo,
} from './repo'

export interface SyncStatus {
  repoPath: string
  branch: string
  ahead: number
  lastPushAt: string | null
  lastResult: 'ok' | 'failed' | 'conflict'
  conflict?: string
}

const statuses = new Map<string, SyncStatus>()

/** App bookkeeping that must never end up in the user's repository. */
const IGNORED_PATHS = new Set(['.leave-db.jsonl'])

function loginForRepo(repoPath: string): string {
  return path.basename(path.dirname(repoPath))
}

async function changedPaths(repo: GitRepo): Promise<string[]> {
  const output = await runGit(repo, [
    'status', '--porcelain', '-z', '--untracked-files=all', '--no-renames',
  ])
  return output
    .split('\0')
    .filter((line) => line !== '')
    .map((line) => line.slice(3))
    .filter((file) => !IGNORED_PATHS.has(path.posix.basename(file)))
}

async function aheadCount(repo: GitRepo, branch: string): Promise<number> {
  const output = await runGit(repo, ['rev-list', '--count', `origin/${branch}..HEAD`])
  return Number(output.trim())
}

export function getSyncStatus(login: string): SyncStatus | null {
  return statuses.get(login) ?? null
}

export function syncConnection(connection: ConnectionRecord): Promise<SyncStatus> {
  return runSerialized(connection.repoPath, async () => {
    const stateDir = path.dirname(path.dirname(connection.repoPath))
    const repo: GitRepo = {
      dir: connection.repoPath,
      env: makeGitEnv(connection.gitlabToken, 'oauth2', stateDir),
    }
    const branch = connection.defaultBranch
    const login = loginForRepo(connection.repoPath)
    const status: SyncStatus = {
      repoPath: connection.repoPath,
      branch,
      ahead: 0,
      lastPushAt: null,
      lastResult: 'failed',
    }
    const publish = (): SyncStatus => {
      statuses.set(login, status)
      return status
    }

    try {
      const paths = await changedPaths(repo)
      if (paths.length > 0) await commitPaths(repo, paths, 'workspace: external changes')

      await fetchBranch(repo, branch)
      const remoteCommits = Number(
        (await runGit(repo, ['rev-list', '--count', `HEAD..origin/${branch}`])).trim()
      )
      if (remoteCommits > 0) {
        const localCommits = await aheadCount(repo, branch)
        const rebased = await rebaseOnto(repo, branch)
        if (!rebased || (await aheadCount(repo, branch)) < localCommits) {
          status.lastResult = 'conflict'
          status.conflict = `Could not rebase onto origin/${branch}`
          status.ahead = await aheadCount(repo, branch)
          return publish()
        }
      }

      await pushBranch(repo, branch)
      status.ahead = await aheadCount(repo, branch)
      status.lastPushAt = new Date().toISOString()
      status.lastResult = 'ok'
    } catch {
      status.lastResult = 'failed'
      status.ahead = await aheadCount(repo, branch).catch(() => 0)
    }

    return publish()
  })
}
