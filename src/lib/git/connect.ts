import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { BOARD_ROOT } from '../board'
import { AuthStore } from '../auth/session-store'
import { PHASES } from '../phases'
import { isSafeSegment } from '../path-guard'
import {
  cloneProject,
  commitPaths,
  listTree,
  makeGitEnv,
  pushBranch,
  runGit,
  type GitRepo,
  type TreeEntry,
} from './repo'

export type ConnectStage = 'cloning' | 'listing' | 'preparing' | 'publishing' | 'done' | 'failed'

export interface ConnectStatus {
  stage: ConnectStage
  error?: string
  project?: string
}

type ConnectInput = {
  login: string
  repoId: number
  repoFullName: string
  defaultBranch: string
  token: string
  stateDir: string
  remoteBaseUrl?: string
}

const FOLDERS = [BOARD_ROOT, 'research', 'inbox', 'skills'] as const
/** The project created in a repository that has no content yet. */
const DEFAULT_PROJECT = 'project-default'
const statuses = new Map<string, ConnectStatus>()
const activeLogins = new Set<string>()

export function isConnecting(login: string): boolean {
  return activeLogins.has(login)
}

export function getConnectStatus(login: string): ConnectStatus {
  return statuses.get(login) ?? { stage: 'failed', error: 'No connect job started' }
}

async function hasCommit(repo: GitRepo): Promise<boolean> {
  try {
    await runGit(repo, ['rev-parse', '--verify', 'HEAD'])
    return true
  } catch {
    return false
  }
}

async function cloneOrInit(input: ConnectInput, repoPath: string, remoteUrl: string): Promise<void> {
  const env = makeGitEnv(input.token)
  const parent = path.dirname(repoPath)

  if (existsSync(repoPath)) {
    let matches = false
    try {
      matches = (await runGit({ dir: repoPath, env }, ['remote', 'get-url', 'origin'])).trim() === remoteUrl
    } catch {
      // A partial directory has no origin and cannot be resumed.
    }

    if (matches) {
      await runGit({ dir: repoPath, env }, ['fetch', 'origin', input.defaultBranch]).catch(() => '')
      return
    }
    await rename(repoPath, `${repoPath}.previous-${randomUUID()}`)
  }

  try {
    await cloneProject({
      dir: repoPath,
      remoteUrl,
      branch: input.defaultBranch,
      token: input.token,
    })
    return
  } catch (error) {
    const heads = await runGit({ dir: parent, env }, ['ls-remote', '--heads', remoteUrl])
    if (heads.trim() !== '') throw error

    await rm(repoPath, { recursive: true, force: true })
    await runGit({ dir: parent, env }, ['init', '--initial-branch', input.defaultBranch, repoPath])
    await runGit({ dir: repoPath, env }, ['remote', 'add', 'origin', remoteUrl])
  }
}

export async function startConnect(
  input: ConnectInput,
  store: AuthStore = new AuthStore(input.stateDir)
): Promise<ConnectStatus> {
  if (activeLogins.has(input.login)) {
    return { stage: 'failed', error: 'A connect job is already running' }
  }
  activeLogins.add(input.login)
  process.env.BENTOBOARD_STATE_DIR = input.stateDir

  const repoPath = path.join(input.stateDir, 'users', input.login, 'repo')
  const base = input.remoteBaseUrl ?? 'https://github.com'
  const remoteUrl = `${base.replace(/\/+$/, '')}/${input.repoFullName.replace(/^\/+|\/+$/g, '')}.git`
  let stage: ConnectStage = 'cloning'

  const record = (next: ConnectStage, error?: string): ConnectStatus => {
    stage = next
    const status: ConnectStatus = { stage: next, project: input.repoFullName }
    if (error !== undefined) status.error = error
    statuses.set(input.login, status)
    return status
  }

  record('cloning')

  try {
    await cloneOrInit(input, repoPath, remoteUrl)

    record('listing')
    const repo: GitRepo = { dir: repoPath, env: makeGitEnv(input.token) }
    const committed = await hasCommit(repo)
    // The clone runs with --no-checkout, so the working tree is empty until HEAD is
    // checked out. Without this the files of a connected project never reach the disk.
    if (committed) await runGit(repo, ['checkout', 'HEAD', '--', '.'])
    const entries: TreeEntry[] = committed ? await listTree(repo, 'HEAD', '') : []
    const present = new Set(entries.filter((entry) => entry.type === 'tree').map((entry) => entry.path))
    const missing = FOLDERS.filter((folder) => !present.has(folder))

    record('preparing')
    const created: string[] = []
    for (const folder of missing) {
      await mkdir(path.join(repoPath, folder), { recursive: true })
      await writeFile(path.join(repoPath, folder, '.gitkeep'), '')
      created.push(`${folder}/.gitkeep`)
    }
    let projects: string[] = []
    if (committed && present.has(BOARD_ROOT)) {
      const projectEntries = await listTree(repo, `HEAD:${BOARD_ROOT}`, '').catch(() => [])
      projects = projectEntries
        .filter((entry) => entry.type === 'tree')
        .map((entry) => entry.path)
        .filter((name) => name !== 'sessions' && isSafeSegment(name))
    }
    if (projects.length === 0) projects = [DEFAULT_PROJECT]

    for (const project of projects) {
      const phaseEntries = await listTree(repo, `HEAD:${BOARD_ROOT}/${project}`, '').catch(() => [])
      const phases = new Set(phaseEntries
        .filter((entry) => entry.type === 'tree')
        .map((entry) => entry.path))

      for (const phase of PHASES) {
        if (phases.has(phase)) continue
        const dir = path.join(repoPath, BOARD_ROOT, project, phase)
        await mkdir(dir, { recursive: true })
        await writeFile(path.join(dir, '.gitkeep'), '')
        created.push(`${BOARD_ROOT}/${project}/${phase}/.gitkeep`)
      }
    }
    if (created.length > 0) {
      await commitPaths(repo, created, 'chore: add workspace folders')
    }

    record('publishing')
    await pushBranch(repo, input.defaultBranch)
    await store.saveConnectionDetails(input.login, {
      githubRepoId: input.repoId,
      repoFullName: input.repoFullName,
      defaultBranch: input.defaultBranch,
      repoPath,
      githubToken: input.token,
    })

    return record('done')
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`Connect job failed for ${input.login}: ${stage}: ${message}`)
    if (error instanceof Error && error.stack !== undefined) console.error(error.stack)
    return record('failed', `${stage}: ${message}`)
  } finally {
    activeLogins.delete(input.login)
  }
}
