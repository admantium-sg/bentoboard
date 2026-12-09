import { isAuthError, SIGN_IN_EXPIRED } from '../auth/github-token'
import { refreshToken as refreshStoredToken } from '../auth/resolve'
import { runSerialized } from './queue'
import {
  commitPaths,
  fetchBranch,
  isNonFastForward,
  makeGitEnv,
  prepareDefaultBranch,
  pushBranch,
  rebaseOnto,
  type GitRepo,
} from './repo'
import { resetToRemote } from './reset'
import { loginDirFor } from './state'
import { reportPublish } from './status'

/** What a publish did. */
export type PublishOutcome = 'ok' | 'conflict' | 'failed' | 'skipped'

export interface PublishResult {
  outcome: PublishOutcome
  /** The files the remote and the app could not agree on. */
  files: string[]
  error?: string
}

/** The workspace of a signed-in user, with everything the publish needs. */
export interface PublishTarget {
  /** The clone of the repository, with the credentials for the remote. */
  repo: GitRepo
  /** The branch of the remote. */
  branch: string
  /** The token for the remote, empty when the app works without GitHub. */
  token: string
  /** The login of the owner, for the status line. */
  login: string
  /** The state directory of the app. */
  stateDir: string
  /** ISO date when the GitHub token runs out, empty when it does not expire. */
  tokenExpiresAt?: string | null
  /** The refresh token of GitHub, empty when there is none. */
  refreshToken?: string
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Publish the local commits to the remote branch.
 *
 * The remote is the source of truth. When the remote moved ahead, its commits are
 * integrated and the push follows once more. When the two cannot be merged, the
 * conflict is reported — the caller drops the clone and follows the remote.
 */
export async function publishBranch(repo: GitRepo, branch: string): Promise<PublishResult> {
  try {
    await pushBranch(repo, branch)
    return { outcome: 'ok', files: [] }
  } catch (error) {
    if (!isNonFastForward(error)) {
      return { outcome: 'failed', files: [], error: message(error) }
    }
  }

  // The remote moved ahead: integrate it and push once more.
  await fetchBranch(repo, branch).catch(() => '')
  const rebase = await rebaseOnto(repo, branch)
  if (!rebase.ok) {
    return { outcome: 'conflict', files: rebase.files }
  }

  try {
    await pushBranch(repo, branch)
    return { outcome: 'ok', files: [] }
  } catch (error) {
    return { outcome: 'failed', files: [], error: message(error) }
  }
}

/**
 * What the publish needs to recover: the clone is recreated when the remote and the
 * app cannot be merged.
 */
export interface PublishContext {
  /** The clone of the workspace. */
  repoPath: string
  /** The branch of the remote. */
  branch: string
  /** The login of the owner, for the status line. */
  login: string
  /** The state directory of the app, it holds the credentials of the remote. */
  stateDir: string
  /** Recreates the clone from the remote. */
  reset: () => Promise<{ ok: boolean; warning?: string; error?: string }>
  /**
   * A fresh GitHub token when the old one expired.
   * Null means the user has to sign in again.
   */
  refreshToken?: () => Promise<string | null>
}

/**
 * The reason a push failed, in words the user reads.
 * An authentication error means the sign-in is gone.
 */
function failureReason(result: PublishResult): string {
  if (isAuthError(result.error)) return SIGN_IN_EXPIRED
  return result.error ?? 'The push failed'
}

/**
 * Publish in the background: the caller returns to the user right away, the push
 * follows. The git operations of the workspace stay in order, the publish waits for
 * the write that triggered it.
 */
export function publishInBackground(repo: GitRepo, context: PublishContext): void {
  void runSerialized(repo.dir, async () => {
    if (context.branch === '') {
      reportPublish(context.login, { outcome: 'skipped' }, context)
      return
    }

    let result = await publishBranch(repo, context.branch)

    // The token expired while the session was open: refresh it and push once more.
    if (result.outcome === 'failed' && isAuthError(result.error) && context.refreshToken !== undefined) {
      const fresh = await context.refreshToken()
      if (fresh === null) {
        result = { outcome: 'failed', files: [], error: SIGN_IN_EXPIRED }
      } else {
        const refreshed: GitRepo = {
          dir: repo.dir,
          env: makeGitEnv(
            fresh,
            'oauth2',
            loginDirFor(context.stateDir, context.login)
          ),
        }
        result = await publishBranch(refreshed, context.branch)
        if (result.outcome === 'failed' && isAuthError(result.error)) {
          result = { outcome: 'failed', files: [], error: SIGN_IN_EXPIRED }
        }
      }
    }

    if (result.outcome === 'conflict') {
      console.warn(
        `git: ${context.repoPath} conflicts with the remote in ${result.files.length} files, the clone follows the remote`,
      )
      const reset = await context.reset()
      reportPublish(
        context.login,
        {
          outcome: 'conflict',
          files: result.files,
          error: reset.ok ? reset.warning : reset.error,
        },
        context,
      )
      return
    }

    if (result.outcome === 'failed') {
      console.error(`git: the push of ${context.repoPath} failed: ${result.error ?? 'unknown error'}`)
    }

    reportPublish(
      context.login,
      result.outcome === 'failed'
        ? { outcome: 'failed', files: [], error: failureReason(result) }
        : result,
      context,
    )
  })
}

/**
 * Commit the work and publish it in the background.
 *
 * The commit is the part the user waits for. The push follows without blocking, the
 * status line shows how it ended.
 */
export async function commitAndPublish(
  target: PublishTarget,
  paths: string[],
  message: string
): Promise<void> {
  // The commit belongs on the default branch and on top of the remote.
  if (target.branch !== '') {
    const prepared = await prepareDefaultBranch(target.repo, target.branch)
    if (!prepared.ok) {
      console.warn(
        `git: ${target.repo.dir} was not fast-forwarded onto ${target.branch}: ${prepared.error ?? 'unknown error'}`,
      )
    }
  }

  const sha = await commitPaths(target.repo, paths, message)
  if (sha === null) return

  publishInBackground(target.repo, {
    repoPath: target.repo.dir,
    branch: target.branch,
    login: target.login,
    stateDir: target.stateDir,
    reset: () => resetToRemote({
      repoPath: target.repo.dir,
      branch: target.branch,
      token: target.token,
      stateDir: target.stateDir,
      login: target.login,
      // The local work is what caused the conflict, it is dropped with the clone.
      carryOver: false,
    }),
    refreshToken: () =>
      refreshStoredToken(target.login, {
        token: target.token,
        expiresAt: target.tokenExpiresAt ?? null,
        refreshToken: target.refreshToken ?? '',
      }),
  })
}
