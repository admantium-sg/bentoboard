import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { chmod, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { isAppOwnedPath } from '../board'

const execFileAsync = promisify(execFile)

const ASKPASS_SCRIPT = `#!/bin/sh
case "$1" in
  *Username*|*username*) printf '%s\\n' "$BB_GIT_USERNAME" ;;
  *Password*|*password*) printf '%s\\n' "$BB_GIT_TOKEN" ;;
esac
`

const ASKPASS_MODE = 0o700
const DIR_MODE = 0o700

export interface GitRepo {
  dir: string
  env: GitEnv
}

export type GitEnv = Record<string, string | undefined>

export interface TreeEntry {
  mode: string
  type: string
  oid: string
  size: number
  path: string
}

export function baseGitEnv(): GitEnv {
  return {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    LANG: process.env.LANG ?? 'C.UTF-8',
  }
}

export function makeGitEnv(
  token: string,
  username = 'x-access-token',
  loginDir: string = path.join(tmpdir(), '.bentoboard-git')
): GitEnv {
  const askpassPath = path.join(loginDir, 'askpass.sh')

  mkdirSync(loginDir, { recursive: true, mode: DIR_MODE })
  chmodSync(loginDir, DIR_MODE)
  writeAskpass(askpassPath)

  return {
    ...baseGitEnv(),
    GIT_ASKPASS: askpassPath,
    GIT_TERMINAL_PROMPT: '0',
    BB_GIT_USERNAME: username,
    BB_GIT_TOKEN: token,
  }
}

function writeAskpass(askpassPath: string): void {
  const tempPath = path.join(
    path.dirname(askpassPath),
    `.askpass.${randomBytes(8).toString('hex')}.tmp`
  )
  try {
    writeFileSync(tempPath, ASKPASS_SCRIPT, { mode: ASKPASS_MODE })
    renameSync(tempPath, askpassPath)
  } finally {
    try {
      unlinkSync(tempPath)
    } catch {
    }
  }
  chmodSync(askpassPath, ASKPASS_MODE)
}

function gitError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  if ('stderr' in error && typeof error.stderr === 'string' && error.stderr.trim() !== '') {
    return error.stderr.trim()
  }
  return error.message
}

export async function runGit(repo: GitRepo, args: string[]): Promise<string> {
  try {
    const result = await execFileAsync('git', args, {
      cwd: repo.dir,
      env: repo.env as NodeJS.ProcessEnv,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
    if (typeof result === 'string') return result
    if (typeof result?.stdout === 'string') return result.stdout
    throw new Error(`git failed: unexpected result from git ${args[0] ?? ''}: ${typeof result}`)
  } catch (error) {
    throw new Error(`git failed: ${gitError(error)}`)
  }
}

export async function cloneProject(input: {
  dir: string
  remoteUrl: string
  branch: string
  token: string
}): Promise<void> {
  const parent = path.dirname(input.dir)
  await mkdir(parent, { recursive: true, mode: DIR_MODE })
  await chmod(parent, DIR_MODE).catch(() => {})
  await runGit({ dir: parent, env: makeGitEnv(input.token, 'x-access-token', parent) }, [
    'clone',
    '--single-branch',
    '--no-checkout',
    '--branch',
    input.branch,
    input.remoteUrl,
    input.dir,
  ])
  await chmod(input.dir, DIR_MODE).catch(() => {})
}

function parseTreeLine(line: string): TreeEntry {
  const separator = line.indexOf('\t')
  if (separator === -1) throw new Error('Invalid git ls-tree output')

  const fields = line.slice(0, separator).split(/\s+/)
  const [mode, type, oid, rawSize] = fields
  const entryPath = line.slice(separator + 1)
  const size = rawSize === '-' ? 0 : Number(rawSize)

  if (
    mode === undefined ||
    type === undefined ||
    oid === undefined ||
    rawSize === undefined ||
    entryPath === '' ||
    !Number.isFinite(size)
  ) {
    throw new Error('Invalid git ls-tree output')
  }

  return { mode, type, oid, size, path: entryPath }
}

async function listTreeEntries(
  repo: GitRepo,
  treeish: string,
  treePath: string,
  recursive: boolean,
  includeTrees = false
): Promise<TreeEntry[]> {
  const args = ['ls-tree', ...(recursive ? ['-r'] : []), ...(includeTrees ? ['-t'] : []), '-l', treeish]
  if (treePath !== '') args.push('--', treePath)

  const output = await runGit(repo, args)
  return output.split('\n').filter((line) => line !== '').map(parseTreeLine)
}

export function listTree(repo: GitRepo, treeish: string, treePath: string): Promise<TreeEntry[]> {
  return listTreeEntries(repo, treeish, treePath, false)
}

export function listTreeRecursive(
  repo: GitRepo,
  treeish: string,
  treePath: string
): Promise<TreeEntry[]> {
  return listTreeEntries(repo, treeish, treePath, true)
}

export function listTreeRecursiveWithDirs(
  repo: GitRepo,
  treeish: string,
  treePath: string
): Promise<TreeEntry[]> {
  return listTreeEntries(repo, treeish, treePath, true, true)
}

export async function readBlob(repo: GitRepo, oid: string): Promise<string> {
  return runGit(repo, ['cat-file', 'blob', oid])
}

const MAX_BLOB_BYTES = 64 * 1024 * 1024

export async function readBlobBytes(repo: GitRepo, oid: string, maxBytes = MAX_BLOB_BYTES): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['cat-file', 'blob', oid], {
      cwd: repo.dir,
      env: repo.env as NodeJS.ProcessEnv,
    })
    const chunks: Buffer[] = []
    const errors: Buffer[] = []
    let total = 0
    child.stdout.on('data', (chunk: Buffer) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      total += buffer.length
      if (total > maxBytes) {
        child.kill()
        reject(new Error(`the blob ${oid} is bigger than ${maxBytes} bytes`))
        return
      }
      chunks.push(buffer)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      errors.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== 0) {
        const stderr = Buffer.concat(errors).toString('utf8').trim()
        reject(
          new Error(
            `git failed: git cat-file blob ${oid} exited with ${code}${stderr === '' ? '' : `: ${stderr}`}`
          )
        )
        return
      }
      resolve(Buffer.concat(chunks))
    })
  })
}

function runGitWithInput(repo: GitRepo, args: string[], input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd: repo.dir, env: repo.env as NodeJS.ProcessEnv })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.stderr.on('data', () => {})
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`git failed: git ${args[0] ?? ''} exited with ${code}`))
        return
      }
      resolve(Buffer.concat(chunks).toString('binary'))
    })
    child.stdin.end(input)
  })
}

export async function readBlobs(repo: GitRepo, oids: string[]): Promise<Map<string, Buffer>> {
  const contents = new Map<string, Buffer>()
  const unique = [...new Set(oids)]
  if (unique.length === 0) return contents

  const output = await runGitWithInput(repo, ['cat-file', '--batch'], `${unique.join('\n')}\n`)

  let offset = 0
  for (const oid of unique) {
    const newline = output.indexOf('\n', offset)
    if (newline === -1) break
    const size = Number(output.slice(offset, newline).split(' ')[2])
    if (!Number.isFinite(size)) break
    contents.set(oid, Buffer.from(output.slice(newline + 1, newline + 1 + size), 'binary'))
    offset = newline + 1 + size + 1
  }
  return contents
}

export async function headFile(
  repo: GitRepo,
  gitPath: string,
  treeish = 'HEAD'
): Promise<{ oid: string; size: number } | null> {
  if (gitPath === '') return null
  const entries = await listTree(repo, treeish, gitPath).catch(() => [])
  const entry = entries.find((candidate) => candidate.type === 'blob' && candidate.path === gitPath)
  if (entry === undefined || entry.mode === '120000') return null
  return { oid: entry.oid, size: entry.size }
}

export async function readRepositoryFile(
  repo: GitRepo,
  gitPath: string,
  treeish = 'HEAD'
): Promise<{ oid: string; size: number; data: Buffer } | null> {
  const head = await headFile(repo, gitPath, treeish)
  if (head === null) return null
  return { oid: head.oid, size: head.size, data: await readBlobBytes(repo, head.oid) }
}

export async function lastCommitTime(repo: GitRepo): Promise<string> {
  return (await runGit(repo, ['log', '-1', '--format=%cI'])).trim()
}

export async function lastCommitDates(
  repo: GitRepo,
  gitPath: string
): Promise<Map<string, string>> {
  const all = await historyDates(repo)
  if (gitPath === '') return all

  const prefix = `${gitPath}/`
  const dates = new Map<string, string>()
  for (const [path, date] of all) {
    if (path === gitPath || path.startsWith(prefix)) dates.set(path, date)
  }
  return dates
}

interface HistoryDates {
  head: string
  dates: Map<string, string>
}

const historyCache = new Map<string, HistoryDates>()

async function historyDates(repo: GitRepo): Promise<Map<string, string>> {
  const head = (await runGit(repo, ['rev-parse', 'HEAD'])).trim()
  const cached = historyCache.get(repo.dir)
  if (cached !== undefined && cached.head === head) return cached.dates

  const dates = new Map<string, string>()
  if (cached !== undefined && (await isAncestor(repo, cached.head, head))) {
    for (const [path, date] of cached.dates) dates.set(path, date)
    await readHistory(repo, [`${cached.head}..${head}`], dates)
  } else {
    await readHistory(repo, [], dates)
  }

  historyCache.set(repo.dir, { head, dates })
  return dates
}

async function readHistory(
  repo: GitRepo,
  range: string[],
  dates: Map<string, string>
): Promise<void> {
  const output = await runGit(repo, ['log', '--format=%x00%cI', '--name-only', ...range])

  const seen = new Set<string>()
  for (const record of output.split('\0')) {
    const lines = record.split('\n')
    const date = lines[0]?.trim()
    if (date === undefined || date === '') continue
    const iso = toUtcIso(date)
    for (const line of lines.slice(1)) {
      const filePath = line.trim()
      if (filePath === '') continue
      if (seen.has(filePath)) continue
      seen.add(filePath)
      dates.set(filePath, iso)
    }
  }
}

function toUtcIso(date: string): string {
  const time = Date.parse(date)
  if (Number.isNaN(time)) return date
  return new Date(time).toISOString()
}

async function isAncestor(repo: GitRepo, older: string, newer: string): Promise<boolean> {
  try {
    await runGit(repo, ['merge-base', '--is-ancestor', older, newer])
    return true
  } catch {
    return false
  }
}

export async function headHasPath(repo: GitRepo, gitPath: string): Promise<boolean> {
  if (gitPath === '') return true
  const entries = await listTree(repo, 'HEAD', gitPath).catch(() => [])
  return entries.length > 0
}

export function workingCopyDiffers(fullPath: string, headContent: string): boolean {
  if (!existsSync(fullPath)) return false
  try {
    return readFileSync(fullPath, 'utf-8') !== headContent
  } catch {
    return false
  }
}

function identityArgs(): string[] {
  return [
    '-c',
    `user.name=${process.env.BENTOBOARD_GIT_AUTHOR_NAME ?? 'BentoBoard'}`,
    '-c',
    `user.email=${process.env.BENTOBOARD_GIT_AUTHOR_EMAIL ?? 'bentoboard@localhost'}`,
  ]
}

export async function commitPaths(
  repo: GitRepo,
  paths: string[],
  message: string
): Promise<string | null> {
  if (paths.length === 0) return null

  const changed = await runGit(repo, ['status', '--porcelain', '--', ...paths])
  if (changed.trim() === '') return null

  await runGit(repo, ['add', '--', ...paths])
  await runGit(repo, [
    ...identityArgs(),
    'commit',
    '-m',
    message,
    '--',
    ...paths,
  ])

  return (await runGit(repo, ['rev-parse', 'HEAD'])).trim()
}

export async function commitMovedPaths(
  repo: GitRepo,
  newPaths: string[],
  oldPaths: string[],
  message: string
): Promise<string | null> {
  const paths = [...newPaths, ...oldPaths]
  if (paths.length === 0) return null

  const changed = await runGit(repo, ['status', '--porcelain', '--', ...paths]).catch(() => '')
  if (changed.trim() === '') return null

  await runGit(repo, [
    ...identityArgs(),
    'commit',
    '-m',
    message,
    '--',
    ...paths,
  ])

  return (await runGit(repo, ['rev-parse', 'HEAD'])).trim()
}

export async function fetchBranch(repo: GitRepo, branch: string): Promise<void> {
  await runGit(repo, ['fetch', 'origin', branch])
}

export interface BranchPreparation {
  ok: boolean
  error?: string
}

export async function prepareDefaultBranch(
  repo: GitRepo,
  branch: string
): Promise<BranchPreparation> {
  if (branch === '') return { ok: true }

  try {
    const current = (await runGit(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim()
    if (current !== branch) await runGit(repo, ['checkout', branch])
  } catch (error) {
    return { ok: false, error: gitError(error) }
  }

  const fastForward = async (): Promise<string | null> => {
    try {
      await runGit(repo, ['merge', '--ff-only', `origin/${branch}`])
      return null
    } catch (error) {
      return gitError(error)
    }
  }

  const failure = await fastForward()
  if (failure === null) return { ok: true }

  const shallow = await runGit(repo, ['rev-parse', '--is-shallow-repository']).catch(() => '')
  if (shallow.trim() === 'true') {
    await runGit(repo, ['fetch', '--unshallow']).catch(() => '')
    const retry = await fastForward()
    if (retry === null) return { ok: true }
    return { ok: false, error: retry }
  }

  return { ok: false, error: failure }
}

export interface RebaseResult {
  ok: boolean
  files: string[]
}

export async function rebaseOnto(repo: GitRepo, branch: string): Promise<RebaseResult> {
  try {
    await runGit(repo, [
      ...identityArgs(),
      'rebase',
      '--empty=keep',
      '--reapply-cherry-picks',
      `origin/${branch}`,
    ])
    return { ok: true, files: [] }
  } catch {
    const output = await runGit(repo, ['diff', '--name-only', '--diff-filter=U']).catch(() => '')
    await runGit(repo, ['rebase', '--abort']).catch(() => '')
    const files = output.split('\n').map((line) => line.trim()).filter((line) => line !== '')
    return { ok: false, files }
  }
}

export async function pushBranch(repo: GitRepo, branch: string): Promise<void> {
  const shallow = (await runGit(repo, ['rev-parse', '--is-shallow-repository'])).trim()
  if (shallow === 'true') await runGit(repo, ['fetch', '--unshallow'])
  await runGit(repo, ['push', 'origin', `HEAD:refs/heads/${branch}`])
}

export function isNonFastForward(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('non-fast-forward') || message.includes('fetch first')
}

export async function pushBranchWithRetry(repo: GitRepo, branch: string): Promise<void> {
  try {
    await pushBranch(repo, branch)
    return
  } catch (error) {
    if (!isNonFastForward(error)) throw error
    await fetchBranch(repo, branch)
    const rebased = await rebaseOnto(repo, branch)
    if (!rebased.ok) throw error
    await pushBranch(repo, branch)
  }
}

export async function changedPaths(repo: GitRepo): Promise<string[]> {
  const output = await runGit(repo, [
    'status', '--porcelain', '-z', '--untracked-files=all', '--no-renames',
  ])
  return output
    .split('\0')
    .filter((line) => line !== '')
    .map((line) => line.slice(3))
    .filter((file) => !isAppOwnedPath(file))
}
