import path from 'node:path'

import type { ConnectionRecord } from '../auth/session-store'
import { runSerialized } from './queue'
import { publishBranch } from './publish'
import { resetToRemote } from './reset'
import {
  commitPaths,
  fetchBranch,
  makeGitEnv,
  pushBranch,
  rebaseOnto,
  runGit,
  type GitRepo,
} from './repo'
import { loginForRepo, stateDirForRepo } from './state'
import { setSyncStatus, type SyncStatus } from './status'

export type { SyncStatus } from './status'
export { getSyncStatus } from './status'

/** App bookkeeping that must never end up in the user's repository. */
const IGNORED_PATHS = new Set(['.leave-db.jsonl'])

/** The paths that differ from the working tree, the files the app did not write. */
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

/**
 * Bring the clone of the workspace in line with the remote and publish what is left.
 *
 * The work of the app is published with the write that made it. What is left here is
 * the work that happened outside the app and the commits of the other writer, which
 * are fetched and integrated.
 *
 * The remote is the source of truth: when the two cannot be merged, the clone is
 * recreated from the remote and the conflict is reported.
 */
export function syncConnection(connection: ConnectionRecord): Promise<SyncStatus> {
  return runSerialized(connection.repoPath, async () => {
    const stateDir = stateDirForRepo(connection.repoPath)
    const repo: GitRepo = {
      dir: connection.repoPath,
      env: makeGitEnv(connection.githubToken, 'oauth2', stateDir),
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
    const publish = (): SyncStatus => setSyncStatus(login, status)
    const reset = () => resetToRemote({
      repoPath: connection.repoPath,
      branch,
      token: connection.githubToken,
      stateDir,
      login,
      // The local work is what caused the conflict, it is dropped with the clone.
      carryOver: false,
    })

    try {
      // The work that happened outside the app is committed and published right away.
      const paths = await changedPaths(repo)
      if (paths.length > 0) {
        await commitPaths(repo, paths, 'workspace: external changes')
        const result = await publishBranch(repo, branch)
        if (result.outcome === 'conflict') {
          const recovery = await reset()
          status.lastResult = 'reset'
          status.conflict = `The clone follows the remote, ${result.files.length} ${result.files.length === 1 ? 'file' : 'files'} conflicted: ${result.files.join(', ')}`
          if (!recovery.ok) status.conflict = `${status.conflict} (${recovery.error ?? 'the clone could not be recreated'})`
          console.warn(`git: ${connection.repoPath} conflicts with the remote, the clone follows the remote`)
          return publish()
        }
        if (result.outcome === 'failed') {
          status.lastResult = 'failed'
          status.conflict = result.error
          console.error(`git: the push of ${connection.repoPath} failed: ${result.error ?? 'unknown error'}`)
          return publish()
        }
      }

      // The commits of the other writer are fetched and integrated.
      await fetchBranch(repo, branch)
      const remoteCommits = Number(
        (await runGit(repo, ['rev-list', '--count', `HEAD..origin/${branch}`])).trim()
      )
      if (remoteCommits > 0) {
        const rebase = await rebaseOnto(repo, branch)
        if (!rebase.ok) {
          const recovery = await reset()
          status.lastResult = 'reset'
          status.conflict = `The clone follows the remote, ${rebase.files.length} ${rebase.files.length === 1 ? 'file' : 'files'} conflicted: ${rebase.files.join(', ')}`
          if (!recovery.ok) status.conflict = `${status.conflict} (${recovery.error ?? 'the clone could not be recreated'})`
          console.warn(`git: ${connection.repoPath} conflicts with the remote, the clone follows the remote`)
          return publish()
        }
      }

      // The safety net: whatever is still local goes to the remote.
      await pushBranch(repo, branch)

      status.ahead = await aheadCount(repo, branch)
      status.lastPushAt = new Date().toISOString()
      status.lastResult = 'ok'
    } catch {
      status.lastResult = 'failed'
      status.ahead = await aheadCount(repo, branch).catch(() => 0)
    }

    console.log(
      `git: ${login} ${branch} ahead ${status.ahead} ${status.lastResult}`,
    )

    return publish()
  })
}
