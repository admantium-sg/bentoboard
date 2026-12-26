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
  /** A problem that did not stop the connect, for example work that could not be merged. */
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

/** The board the app creates when a repository has none. */
const DEFAULT_PROJECT = 'default'
const statuses = new Map<string, ConnectStatus>()
const activeLogins = new Set<string>()

export function isConnecting(login: string): boolean {
  return activeLogins.has(login)
}

export function getConnectStatus(login: string): ConnectStatus {
  // No job runs for this login: nothing was started, or the in-memory map lost the
  // entry — a restart of the server empties it. That is an idle state, not a failed
  // connection. A page that never started a job must not read an error here.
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
  /** The clone was made again from the remote. */
  fresh: boolean
  /** A problem that did not stop the connect. */
  warning?: string
}


/** Remove the copies of earlier versions that a reconnect left behind. */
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
      // A partial directory has no origin and cannot be resumed.
    }

    if (matches) {
      const repo: GitRepo = { dir: repoPath, env }
      await runGit(repo, ['fetch', 'origin', input.defaultBranch]).catch(() => '')
      // The history has to be complete, a shallow clone cannot tell what the remote holds.
      await unshallow(repo, input.defaultBranch)

      const decision = resolveReconnect({
        localTip: await commitTip(repo, 'HEAD'),
        remoteTip: await commitTip(repo, `origin/${input.defaultBranch}`),
        remoteHasExtraCommits: await remoteHasExtraCommits(repo, input.defaultBranch),
      })

      if (decision === 'recreate') {
        // The remote moved ahead: it is authoritative, the local copy is stale. The work of
        // the old copy is kept as a patch and put back into the new clone.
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
    // The clone holds a private repository: only the owner of the host reads it.
    await chmod(repoPath, 0o700).catch(() => {})
    return { fresh: true }
  }
}

/** The board of a project, with one folder per phase. */
async function createBoard(repo: GitRepo, project: string, created: string[]): Promise<void> {
  for (const phase of PHASES) {
    const dir = path.join(repo.dir, BOARD_ROOT, project, phase)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, '.gitkeep'), '')
    created.push(`${BOARD_ROOT}/${project}/${phase}/.gitkeep`)
  }
}

/**
 * The four folders of the workspace, inside the folder of the app.
 *
 * They live in `bentoboard/`, never in the root of the repository: the root
 * belongs to the user.
 */
async function createWorkspaceFolders(repo: GitRepo, created: string[]): Promise<void> {
  for (const folder of WORKSPACE_ROOTS) {
    const dir = path.join(repo.dir, folder)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, '.gitkeep'), '')
    created.push(`${folder}/.gitkeep`)
  }

  // The registry of the horizons: the names and their order. A new workspace
  // starts with the three horizons of the presets.
  await writeFile(path.join(repo.dir, HORIZONS_FILE), horizonsFileContent([...PRESET_HORIZONS]), 'utf-8')
  created.push(HORIZONS_FILE)
}

/**
 * The folders of a workspace that was created before the app had a folder of
 * its own.
 *
 * Only a board that looks like a board counts: a project folder with a phase
 * folder in it. A folder named `projects` that belongs to the user is left
 * alone — the app never moves the content of the user.
 */
async function legacyWorkspaceFolders(repo: GitRepo): Promise<string[]> {
  const root = await listTree(repo, 'HEAD', '').catch(() => [])
  const names = root.map((entry) => entry.path)
  // The workspace already has its own folder: there is nothing to migrate.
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

/**
 * Move a path of the working copy.
 *
 * The path moves on the disk, git records the move in the index: the new path
 * is added, the old path is removed. The history of the files stays intact.
 */
async function movePath(repo: GitRepo, from: string, to: string): Promise<void> {
  await mkdir(path.dirname(path.join(repo.dir, to)), { recursive: true })
  await rename(path.join(repo.dir, from), path.join(repo.dir, to))
  await runGit(repo, ['add', '-A', '--', to])
  await runGit(repo, ['rm', '-r', '--cached', '--ignore-unmatch', '--', from])
}

/**
 * Move a workspace of the old layout into the folder of the app.
 *
 * The move is one commit: nothing is copied, nothing is lost, the history of
 * the files stays intact. The file of the leave tracker comes along — it is
 * bookkeeping of the app and belongs to the app.
 */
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
      // The clone runs with --no-checkout: the files of HEAD are not on the disk.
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
  // The login becomes a path segment: it is checked before it is used as one.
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
    // The clone runs with --no-checkout, so the working tree is empty until HEAD is
    // checked out. Without this the files of a connected project never reach the disk.
    // An existing clone is left alone, its working tree may hold work that is not committed.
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
      // An empty repository: the app needs somewhere to work.
      await createWorkspaceFolders(repo, created)
      await createBoard(repo, DEFAULT_PROJECT, created)
    } else {
      // A workspace of the old layout moves into the folder of the app.
      const moved = await migrateLegacyWorkspace(repo)
      const boardMoved = moved.includes(LEGACY_BOARD_ROOT)
      if (!boardMoved && projects.length === 0) {
        // The repository has content but no board: it gets the default one.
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
