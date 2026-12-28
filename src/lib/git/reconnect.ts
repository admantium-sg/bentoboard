import { existsSync } from 'node:fs'
import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { runGit, type GitRepo } from './repo'

export type ReconnectDecision = 'reuse' | 'recreate'

export interface ReconnectState {
  localTip: string | null
  remoteTip: string | null
  remoteHasExtraCommits: boolean
}

export function resolveReconnect(state: ReconnectState): ReconnectDecision {
  if (state.localTip === null) return 'recreate'
  if (state.remoteTip === null) return 'reuse'
  if (state.remoteHasExtraCommits) return 'recreate'
  return 'reuse'
}

export async function commitTip(repo: GitRepo, ref: string): Promise<string | null> {
  const output = (await runGit(repo, ['rev-parse', '--verify', ref]).catch(() => '')).trim()
  return output === '' ? null : output
}

export async function remoteHasExtraCommits(repo: GitRepo, branch: string): Promise<boolean> {
  const output = (await runGit(repo, ['rev-list', '--count', `HEAD..origin/${branch}`]).catch(() => '0')).trim()
  return Number(output) > 0
}

export async function unshallow(repo: GitRepo, branch: string): Promise<void> {
  const shallow = (await runGit(repo, ['rev-parse', '--is-shallow-repository']).catch(() => 'false')).trim()
  if (shallow !== 'true') return
  await runGit(repo, ['fetch', '--unshallow', 'origin', branch]).catch(() => '')
}

export interface DeltaCapture {
  directory: string
  patchPath: string
  untracked: string[]
}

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
