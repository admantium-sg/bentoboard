import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chmod, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import {
  BOARD_ROOT,
  HORIZONS_FILE,
  LEGACY_BOARD_ROOT,
  LEGACY_LEAVE_DB_FILE,
  LEGACY_ROOTS,
  WORKSPACE_DIR,
  WORKSPACE_ROOTS,
} from '../board'
import { horizonsFileContent, PRESET_HORIZONS } from '../horizon'
import { AuthStore } from '../auth/session-store'
import { PHASES, isPhase } from '../phases'
import { isSafeSegment } from '../path-guard'
import {
  cloneProject,
  commitMovedPaths,
  commitPaths,
  listTree,
  makeGitEnv,
  pushBranchWithRetry,
  runGit,
  type GitRepo,
} from './repo'
import { loginDirFor, repoPathFor } from './state'
import { resetToRemote } from './reset'
import {
  commitTip,
  remoteHasExtraCommits,
  resolveReconnect,
  unshallow,
} from './reconnect'

export type ConnectStage =
  | 'idle'
  | 'cloning'
  | 'listing'
  | 'preparing'
  | 'publishing'
  | 'done'
  | 'failed'

export interface ConnectStatus {
  stage: ConnectStage
  error?: string
  project?: string
  warning?: string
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

const DEFAULT_PROJECT = 'default'
const statuses = new Map<string, ConnectStatus>()
const activeLogins = new Set<string>()

export function isConnecting(login: string): boolean {
  return activeLogins.has(login)
}

export function getConnectStatus(login: string): ConnectStatus {
  return statuses.get(login) ?? { stage: 'idle' }
}

async function hasCommit(repo: GitRepo): Promise<boolean> {
  try {
    await runGit(repo, ['rev-parse', '--verify', 'HEAD'])
    return true
  } catch {
    return false
  }
}

interface CloneOutcome {
  fresh: boolean
  warning?: string
}


async function removePreviousCopies(repoPath: string): Promise<void> {
  const parent = path.dirname(repoPath)
  const entries = await readdir(parent).catch(() => [] as string[])
  for (const entry of entries) {
    if (!entry.startsWith('repo.previous-')) continue
    await rm(path.join(parent, entry), { recursive: true, force: true }).catch(() => '')
  }
}

async function cloneOrInit(input: ConnectInput, repoPath: string, remoteUrl: string): Promise<CloneOutcome> {
  const env = makeGitEnv(input.token, 'x-access-token', loginDirFor(input.stateDir, input.login))
  const parent = path.dirname(repoPath)

  if (existsSync(repoPath)) {
    let matches = false
    try {
      matches = (await runGit({ dir: repoPath, env }, ['remote', 'get-url', 'origin'])).trim() === remoteUrl
    } catch {
    }

    if (matches) {
      const repo: GitRepo = { dir: repoPath, env }
      await runGit(repo, ['fetch', 'origin', input.defaultBranch]).catch(() => '')
      await unshallow(repo, input.defaultBranch)

      const decision = resolveReconnect({
        localTip: await commitTip(repo, 'HEAD'),
        remoteTip: await commitTip(repo, `origin/${input.defaultBranch}`),
        remoteHasExtraCommits: await remoteHasExtraCommits(repo, input.defaultBranch),
      })

      if (decision === 'recreate') {
        const result = await resetToRemote({
          repoPath,
          branch: input.defaultBranch,
          token: input.token,
          stateDir: input.stateDir,
          login: input.login,
        })
        if (!result.ok) throw new Error(result.error ?? 'The clone could not be recreated')
        return { fresh: true, warning: result.warning }
      }

      return { fresh: false }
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
    return { fresh: true }
  } catch (error) {
    const heads = await runGit({ dir: parent, env }, ['ls-remote', '--heads', remoteUrl])
    if (heads.trim() !== '') throw error

    await rm(repoPath, { recursive: true, force: true })
    await runGit({ dir: parent, env }, ['init', '--initial-branch', input.defaultBranch, repoPath])
    await runGit({ dir: repoPath, env }, ['remote', 'add', 'origin', remoteUrl])
    await chmod(repoPath, 0o700).catch(() => {})
    return { fresh: true }
  }
}

async function createBoard(repo: GitRepo, project: string, created: string[]): Promise<void> {
  for (const phase of PHASES) {
    const dir = path.join(repo.dir, BOARD_ROOT, project, phase)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, '.gitkeep'), '')
    created.push(`${BOARD_ROOT}/${project}/${phase}/.gitkeep`)
  }
}

async function createWorkspaceFolders(repo: GitRepo, created: string[]): Promise<void> {
  for (const folder of WORKSPACE_ROOTS) {
    const dir = path.join(repo.dir, folder)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, '.gitkeep'), '')
    created.push(`${folder}/.gitkeep`)
  }

  await writeFile(path.join(repo.dir, HORIZONS_FILE), horizonsFileContent([...PRESET_HORIZONS]), 'utf-8')
  created.push(HORIZONS_FILE)
}

async function legacyWorkspaceFolders(repo: GitRepo): Promise<string[]> {
  const root = await listTree(repo, 'HEAD', '').catch(() => [])
  const names = root.map((entry) => entry.path)
  if (names.includes(WORKSPACE_DIR)) return []
  if (!names.includes(LEGACY_BOARD_ROOT)) return []

  const projects = await listTree(repo, `HEAD:${LEGACY_BOARD_ROOT}`, '').catch(() => [])
  for (const project of projects.filter((entry) => entry.type === 'tree')) {
    const lanes = await listTree(repo, `HEAD:${LEGACY_BOARD_ROOT}/${project.path}`, '').catch(() => [])
    if (lanes.some((lane) => lane.type === 'tree' && isPhase(lane.path))) {
      return LEGACY_ROOTS.filter((name) => names.includes(name))
    }
  }
  return []
}

async function movePath(repo: GitRepo, from: string, to: string): Promise<void> {
  await mkdir(path.dirname(path.join(repo.dir, to)), { recursive: true })
  await rename(path.join(repo.dir, from), path.join(repo.dir, to))
  await runGit(repo, ['add', '-A', '--', to])
  await runGit(repo, ['rm', '-r', '--cached', '--ignore-unmatch', '--', from])
}

async function migrateLegacyWorkspace(repo: GitRepo): Promise<string[]> {
  const folders = await legacyWorkspaceFolders(repo)
  const root = await listTree(repo, 'HEAD', '').catch(() => [])
  const hasDatabase = root.some(
    (entry) => entry.type === 'blob' && entry.path === LEGACY_LEAVE_DB_FILE
  )
  if (folders.length === 0 && !hasDatabase) return []

  await mkdir(path.join(repo.dir, WORKSPACE_DIR), { recursive: true })

  const moved: string[] = []
  for (const folder of folders) {
    const source = path.join(repo.dir, folder)
    if (!existsSync(source)) {
      await runGit(repo, ['checkout', 'HEAD', '--', folder])
    }
    await movePath(repo, folder, `${WORKSPACE_DIR}/${folder}`)
    moved.push(folder)
  }

  if (hasDatabase) {
    const source = path.join(repo.dir, LEGACY_LEAVE_DB_FILE)
    if (!existsSync(source)) await runGit(repo, ['checkout', 'HEAD', '--', LEGACY_LEAVE_DB_FILE])
    await movePath(repo, LEGACY_LEAVE_DB_FILE, `${WORKSPACE_DIR}/${LEGACY_LEAVE_DB_FILE}`)
    moved.push(LEGACY_LEAVE_DB_FILE)
  }

  await commitMovedPaths(
    repo,
    moved.map((name) => `${WORKSPACE_DIR}/${name}`),
    moved,
    'chore: move the workspace into the bentoboard folder'
  )
  return moved
}

export async function startConnect(
  input: ConnectInput,
  store: AuthStore = new AuthStore(input.stateDir)
): Promise<ConnectStatus> {
  if (activeLogins.has(input.login)) {
    return { stage: 'failed', error: 'A connect job is already running' }
  }
  if (!isSafeSegment(input.login)) {
    return { stage: 'failed', error: 'The login is not a valid name' }
  }
  activeLogins.add(input.login)
  process.env.BENTOBOARD_STATE_DIR = input.stateDir

  const repoPath = repoPathFor(input.stateDir, input.login)
  const base = input.remoteBaseUrl ?? 'https://github.com'
  const remoteUrl = `${base.replace(/\/+$/, '')}/${input.repoFullName.replace(/^\/+|\/+$/g, '')}.git`
  let stage: ConnectStage = 'cloning'
  let warning: string | undefined

  const record = (next: ConnectStage, error?: string): ConnectStatus => {
    stage = next
    const status: ConnectStatus = { stage: next, project: input.repoFullName }
    if (error !== undefined) status.error = error
    if (warning !== undefined) status.warning = warning
    statuses.set(input.login, status)
    return status
  }

  record('cloning')

  try {
    const outcome = await cloneOrInit(input, repoPath, remoteUrl)

    record('listing')
    const repo: GitRepo = {
      dir: repoPath,
      env: makeGitEnv(input.token, 'x-access-token', loginDirFor(input.stateDir, input.login)),
    }
    const committed = await hasCommit(repo)
    if (committed && outcome.fresh) await runGit(repo, ['checkout', 'HEAD', '--', '.'])

    if (outcome.warning !== undefined) warning = outcome.warning


    record('preparing')
    const created: string[] = []
    const boardEntries = committed ? await listTree(repo, `HEAD:${BOARD_ROOT}`, '').catch(() => []) : []
    const projects = boardEntries
      .filter((entry) => entry.type === 'tree')
      .map((entry) => entry.path)
      .filter((name) => name !== 'sessions' && isSafeSegment(name))

    if (!committed) {
      await createWorkspaceFolders(repo, created)
      await createBoard(repo, DEFAULT_PROJECT, created)
    } else {
      const moved = await migrateLegacyWorkspace(repo)
      const boardMoved = moved.includes(LEGACY_BOARD_ROOT)
      if (!boardMoved && projects.length === 0) {
        await createWorkspaceFolders(repo, created)
        await createBoard(repo, DEFAULT_PROJECT, created)
      }
    }
    if (created.length > 0) {
      await commitPaths(repo, created, 'chore: add workspace folders')
    }

    record('publishing')
    await pushBranchWithRetry(repo, input.defaultBranch)
    await store.saveConnectionDetails(input.login, {
      githubRepoId: input.repoId,
      repoFullName: input.repoFullName,
      defaultBranch: input.defaultBranch,
      repoPath,
      githubToken: input.token,
    })
    await removePreviousCopies(repoPath)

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
