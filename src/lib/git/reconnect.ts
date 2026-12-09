import { existsSync } from 'node:fs'
import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { runGit, type GitRepo } from './repo'

/** What a reconnect does with a local clone that already exists. */
export type ReconnectDecision = 'reuse' | 'recreate'

export interface ReconnectState {
  /** The commit of the local clone, null when the clone has no commit yet. */
  localTip: string | null
  /** The commit of the remote branch, null when the branch does not exist. */
  remoteTip: string | null
  /** Whether the remote branch holds commits the local clone does not have. */
  remoteHasExtraCommits: boolean
}

/**
 * The remote is the source of truth. A clone that misses commits of the remote branch is
 * stale: it is thrown away and cloned again, the local work is carried over as a patch.
 */
export function resolveReconnect(state: ReconnectState): ReconnectDecision {
  if (state.localTip === null) return 'recreate'
  if (state.remoteTip === null) return 'reuse'
  if (state.remoteHasExtraCommits) return 'recreate'
  return 'reuse'
}

/** The commit a ref points at, null when the ref does not exist. */
export async function commitTip(repo: GitRepo, ref: string): Promise<string | null> {
  const output = (await runGit(repo, ['rev-parse', '--verify', ref]).catch(() => '')).trim()
  return output === '' ? null : output
}

/**
 * Whether the remote branch holds commits the local clone does not have. The history has to
 * be complete for the answer to be right, a shallow clone cannot tell.
 */
export async function remoteHasExtraCommits(repo: GitRepo, branch: string): Promise<boolean> {
  const output = (await runGit(repo, ['rev-list', '--count', `HEAD..origin/${branch}`]).catch(() => '0')).trim()
  return Number(output) > 0
}

/** Fetch the full history of a branch, so the ancestry of the clone is known. */
export async function unshallow(repo: GitRepo, branch: string): Promise<void> {
  const shallow = (await runGit(repo, ['rev-parse', '--is-shallow-repository']).catch(() => 'false')).trim()
  if (shallow !== 'true') return
  await runGit(repo, ['fetch', '--unshallow', 'origin', branch]).catch(() => '')
}

export interface DeltaCapture {
  /** The directory that holds the patch and the untracked files. */
  directory: string
  /** The patch file inside the directory. */
  patchPath: string
  /** The paths that git did not track. */
  untracked: string[]
}

/**
 * Capture the work of a clone that is about to be thrown away: everything the local copy
 * holds and the remote does not, committed or not.
 */
export async function captureDelta(
  repo: GitRepo,
  branch: string,
  directory: string
): Promise<DeltaCapture | null> {
  const base = (await runGit(repo, ['merge-base', 'HEAD', `origin/${branch}`]).catch(() => '')).trim()
  const patch = await runGit(repo, ['diff', '--binary', base === '' ? 'HEAD' : base]).catch(() => '')
  const untracked = (await runGit(repo, ['ls-files', '--others', '--exclude-standard']).catch(() => ''))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

  if (patch.trim() === '' && untracked.length === 0) return null

  await mkdir(directory, { recursive: true, mode: 0o700 })
  const patchPath = path.join(directory, 'delta.patch')
  await writeFile(patchPath, patch, { mode: 0o600 })

  if (untracked.length > 0) {
    for (const file of untracked) {
      const target = path.join(directory, 'untracked', file)
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
      await copyFile(path.join(repo.dir, file), target).catch(() => '')
      await chmod(target, 0o600).catch(() => {})
    }
  }

  return { directory, patchPath, untracked }
}

export interface DeltaResult {
  applied: boolean
  error?: string
}

/**
 * Put the captured work back into a fresh clone. The patch is merged with the three-way
 * merge when the history is complete, a plain apply is the fallback. A patch that does not
 * apply is kept, the work is never thrown away.
 */
export async function applyDelta(repo: GitRepo, capture: DeltaCapture): Promise<DeltaResult> {
  const patch = await readPatch(capture.patchPath)
  if (patch.trim() !== '') {
    const merged = await runGit(repo, ['apply', '--3way', '--whitespace=nowarn', capture.patchPath])
      .then(() => true)
      .catch(() => false)
    if (!merged) {
      const applied = await runGit(repo, ['apply', '--whitespace=nowarn', capture.patchPath])
        .then(() => true)
        .catch(() => false)
      if (!applied) {
        return { applied: false, error: 'The local changes do not apply to the new clone' }
      }
    }
  }

  for (const file of capture.untracked) {
    const source = path.join(capture.directory, 'untracked', file)
    const target = path.join(repo.dir, file)
    if (!existsSync(source) || existsSync(target)) continue
    await mkdir(path.dirname(target), { recursive: true })
    await copyFile(source, target).catch(() => '')
  }

  return { applied: true }
}

async function readPatch(patchPath: string): Promise<string> {
  return readFile(patchPath, 'utf8').catch(() => '')
}
