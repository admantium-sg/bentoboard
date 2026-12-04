import { runSerialized } from './queue'
import { commitPaths, fetchBranch, isNonFastForward, pushBranch, rebaseOnto, type GitRepo } from './repo'
import { resetToRemote } from './reset'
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
  /** Recreates the clone from the remote. */
  reset: () => Promise<{ ok: boolean; warning?: string; error?: string }>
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

    const result = await publishBranch(repo, context.branch)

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

    reportPublish(context.login, result, context)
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
  const sha = await commitPaths(target.repo, paths, message)
  if (sha === null) return

  publishInBackground(target.repo, {
    repoPath: target.repo.dir,
    branch: target.branch,
    login: target.login,
    reset: () => resetToRemote({
      repoPath: target.repo.dir,
      branch: target.branch,
      token: target.token,
      stateDir: target.stateDir,
      login: target.login,
      // The local work is what caused the conflict, it is dropped with the clone.
      carryOver: false,
    }),
  })
}
