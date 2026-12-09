import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import path from 'node:path'

import { applyDelta, captureDelta, unshallow } from './reconnect'
import { changedPaths, cloneProject, commitPaths, makeGitEnv, runGit, type GitRepo } from './repo'
import { loginDirFor } from './state'

export interface ResetInput {
  /** The clone of the workspace. */
  repoPath: string
  /** The branch of the remote. */
  branch: string
  /** The token for the remote. */
  token: string
  /** The state directory, the delta of the local work is kept there. */
  stateDir: string
  /** The login of the owner. */
  login: string
  /**
   * Carry the work of the working tree over into the fresh clone.
   * A conflict is dropped: the local work is what caused it.
   */
  carryOver?: boolean
}

export interface ResetResult {
  ok: boolean
  error?: string
  /** The local work that did not merge back into the fresh clone. */
  warning?: string
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function deltaDirectory(stateDir: string, login: string): string {
  return path.join(stateDir, 'deltas', login, `${Date.now()}-${randomUUID()}`)
}

/**
 * Drop the clone and clone the remote again.
 *
 * The remote is the source of truth. The local commits are dropped, the work in the
 * working tree is carried over as a patch and committed into the fresh clone.
 */
export async function resetToRemote(input: ResetInput): Promise<ResetResult> {
  const env = makeGitEnv(input.token, 'x-access-token', loginDirFor(input.stateDir, input.login))
  const repo: GitRepo = { dir: input.repoPath, env }

  const remoteUrl = (await runGit(repo, ['remote', 'get-url', 'origin']).catch(() => '')).trim()
  if (remoteUrl === '') return { ok: false, error: 'The clone has no origin' }

  const delta = input.carryOver === false
    ? null
    : await captureDelta(repo, input.branch, deltaDirectory(input.stateDir, input.login))
  await rm(input.repoPath, { recursive: true, force: true })

  try {
    await cloneProject({
      dir: input.repoPath,
      remoteUrl,
      branch: input.branch,
      token: input.token,
    })
  } catch (error) {
    return { ok: false, error: message(error) }
  }

  const fresh: GitRepo = { dir: input.repoPath, env }
  await unshallow(fresh, input.branch)
  // The clone runs with --no-checkout, the files of the repository reach the disk here.
  await runGit(fresh, ['checkout', 'HEAD', '--', '.']).catch(() => '')

  if (delta !== null) {
    const merged = await applyDelta(fresh, delta)
    if (merged.applied) {
      await commitPaths(fresh, await changedPaths(fresh), 'chore(workspace): restore local work after reset')
    } else {
      // The patch left the conflicts in the working tree, the clone has to be clean.
      await runGit(fresh, ['reset', '--hard', 'HEAD']).catch(() => '')
      await runGit(fresh, ['checkout', '--', '.']).catch(() => '')
      return { ok: true, warning: `The local work did not merge, the patch is kept at ${delta.patchPath}` }
    }
  }

  return { ok: true }
}
