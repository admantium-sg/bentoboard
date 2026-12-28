import { isAuthError, SIGN_IN_EXPIRED } from '../auth/github-token'
import { resolveGitHubToken } from '../auth/resolve'
import type { ConnectionRecord } from '../auth/session-store'
import { runSerialized } from './queue'
import { publishBranch } from './publish'
import { resetToRemote } from './reset'
import {
  changedPaths,
  commitPaths,
  fetchBranch,
  makeGitEnv,
  prepareDefaultBranch,
  pushBranch,
  rebaseOnto,
  runGit,
  type GitRepo,
} from './repo'
import { loginForRepo, loginDirFor, stateDirForRepo } from './state'
import { setSyncStatus, type SyncStatus } from './status'

export type { SyncStatus } from './status'
export { getSyncStatus } from './status'

async function aheadCount(repo: GitRepo, branch: string): Promise<number> {
  const output = await runGit(repo, ['rev-list', '--count', `origin/${branch}..HEAD`])
  return Number(output.trim())
}

export function syncConnection(connection: ConnectionRecord): Promise<SyncStatus> {
  return runSerialized(connection.repoPath, async () => {
    const stateDir = stateDirForRepo(connection.repoPath)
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

    const resolution = await resolveGitHubToken(login, {
      token: connection.githubToken,
      expiresAt: connection.tokenExpiresAt ?? null,
      refreshToken: connection.refreshToken ?? '',
    })
    if (resolution.expired) {
      status.lastResult = 'failed'
      status.error = SIGN_IN_EXPIRED
      console.error(`git: ${login} ${branch} the GitHub sign-in expired`)
      return publish()
    }

    const repo: GitRepo = {
      dir: connection.repoPath,
      env: makeGitEnv(resolution.token, 'oauth2', loginDirFor(stateDir, login)),
    }
    const reset = () => resetToRemote({
      repoPath: connection.repoPath,
      branch,
      token: resolution.token,
      stateDir,
      login,
      carryOver: false,
    })

    try {
      const prepared = await prepareDefaultBranch(repo, branch)
      if (!prepared.ok) {
        console.warn(
          `git: ${connection.repoPath} was not fast-forwarded onto ${branch}: ${prepared.error ?? 'unknown error'}`,
        )
      }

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
          status.error = isAuthError(result.error) ? SIGN_IN_EXPIRED : result.error
          console.error(`git: the push of ${connection.repoPath} failed: ${result.error ?? 'unknown error'}`)
          return publish()
        }
      }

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

      await pushBranch(repo, branch)

      status.ahead = await aheadCount(repo, branch)
      status.lastPushAt = new Date().toISOString()
      status.lastResult = 'ok'
      status.error = undefined
    } catch (error) {
      status.lastResult = 'failed'
      status.error = isAuthError(error)
        ? SIGN_IN_EXPIRED
        : error instanceof Error
          ? error.message
          : String(error)
      status.ahead = await aheadCount(repo, branch).catch(() => 0)
    }

    console.log(
      `git: ${login} ${branch} ahead ${status.ahead} ${status.lastResult}`,
    )

    return publish()
  })
}
