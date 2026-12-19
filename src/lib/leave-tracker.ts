/**
 * Leave File Tracker - JSON Lines DB
 * Server-only module - do not import from client components
 *
 * The files come from the repository, the database is local app bookkeeping.
 */

import 'server-only'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

import { isDoneContent } from './done-marker'
import { LEGACY_LEAVE_DB_FILE, LEAVE_DB_FILE } from './board'
import { baseGitEnv, headFile, lastCommitTime, listTreeRecursive, readBlobs, type GitRepo } from './git/repo'

const TRACKED_EXTENSIONS = ['.md', '.txt', '.pdf', '.json', '.yaml', '.yml']

export type LeaveStatus = 'open' | 'done' | 'modified'

export interface LeaveEntry {
  path: string
  status: LeaveStatus
  md5: string
  created_at: string
  done_at?: string
  md5_at_done?: string
  /** Size and modification time of the file when the entry was written. */
  size?: number
  mtime?: number
}

/**
 * The path of the database of the leave tracker.
 *
 * The database lives in the folder of the app. A workspace that was created
 * before the change still has its database in the root of the repository — it
 * is read from there until the workspace is migrated.
 */
function getDbPath(workspaceRoot: string): string {
  const current = path.join(workspaceRoot, LEAVE_DB_FILE)
  if (fs.existsSync(current)) return current
  const legacy = path.join(workspaceRoot, LEGACY_LEAVE_DB_FILE)
  if (fs.existsSync(legacy)) return legacy
  return current
}

function gitRepo(workspaceRoot: string): GitRepo {
  return { dir: workspaceRoot, env: baseGitEnv() }
}

function computeMd5(content: Buffer): string {
  return crypto.createHash('md5').update(content).digest('hex')
}

/** Read all entries from the JSON Lines DB */
export function readEntries(workspaceRoot: string): LeaveEntry[] {
  const dbPath = getDbPath(workspaceRoot)
  if (!fs.existsSync(dbPath)) return []

  const lines = fs.readFileSync(dbPath, 'utf-8').split('\n').filter(Boolean)
  const byPath = new Map<string, LeaveEntry>()

  for (const line of lines) {
    try {
      const entry = JSON.parse(line) as LeaveEntry
      if (typeof entry.path === 'string') {
        byPath.set(entry.path, entry)
      }
    } catch {
      // Skip malformed lines
    }
  }

  return Array.from(byPath.values())
}

/** Get a single entry by path */
export function getEntry(workspaceRoot: string, filePath: string): LeaveEntry | null {
  const entries = readEntries(workspaceRoot)
  return entries.find((e) => e.path === filePath) ?? null
}

/** Replace one change; the file holds only the latest entry per path */
export function upsertEntry(workspaceRoot: string, entry: LeaveEntry): void {
  const byPath = new Map(readEntries(workspaceRoot).map((item) => [item.path, item]))
  const existing = byPath.get(entry.path)
  byPath.set(entry.path, {
    ...entry,
    created_at: existing?.created_at ?? entry.created_at,
  })

  writeEntries(workspaceRoot, byPath)
}

function writeEntries(workspaceRoot: string, byPath: Map<string, LeaveEntry>): void {
  const dbPath = getDbPath(workspaceRoot)
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  // Write through a temporary file and rename so a crash cannot truncate the database.
  const tempPath = `${dbPath}.${crypto.randomBytes(8).toString('hex')}.tmp`
  fs.writeFileSync(
    tempPath,
    Array.from(byPath.values()).map((item) => JSON.stringify(item)).join('\n') + '\n',
    'utf-8',
  )
  try {
    fs.renameSync(tempPath, dbPath)
  } catch (error) {
    fs.rmSync(tempPath, { force: true })
    throw error
  }
}

interface FileState {
  md5: string
  size: number
  mtime: number
}

/** The content hash and size of a file in HEAD. */
async function fileState(workspaceRoot: string, filePath: string): Promise<FileState | null> {
  const repo = gitRepo(workspaceRoot)
  const file = await headFile(repo, filePath)
  if (file === null) return null

  const content = (await readBlobs(repo, [file.oid])).get(file.oid)
  if (content === undefined) return null
  const mtime = Date.parse(await lastCommitTime(repo))
  return {
    md5: computeMd5(content),
    size: file.size,
    mtime: Number.isFinite(mtime) ? mtime : 0,
  }
}

/**
 * The hash of a content.
 *
 * The same hash as the one of the file in the repository, so the database and the
 * file can be compared.
 */
export function contentMd5(content: string | Buffer): string {
  return computeMd5(Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'))
}

/**
 * Write the state of a file into the local database.
 *
 * The database is local bookkeeping: it holds the hash that tells a modified file
 * from an untouched one. The state itself lives in the file — the marker in the
 * frontmatter — so the database never decides whether a file is done.
 */
export function recordStatus(
  workspaceRoot: string,
  filePath: string,
  status: LeaveStatus,
  md5: string
): LeaveEntry {
  const now = new Date().toISOString()
  const entry: LeaveEntry = {
    path: filePath,
    status,
    md5,
    created_at: now,
    ...(status === 'done' ? { done_at: now, md5_at_done: md5 } : {}),
  }

  upsertEntry(workspaceRoot, entry)
  return entry
}

/** Mark a file as done */
export async function markDone(workspaceRoot: string, filePath: string): Promise<LeaveEntry> {
  const state = await fileState(workspaceRoot, filePath)
  if (state === null) throw new Error(`File not found in the repository: ${filePath}`)

  return recordStatus(workspaceRoot, filePath, 'done', state.md5)
}

/** Reopen a file (mark as open) */
export async function markOpen(workspaceRoot: string, filePath: string): Promise<LeaveEntry> {
  const state = await fileState(workspaceRoot, filePath)
  if (state === null) throw new Error(`File not found in the repository: ${filePath}`)

  return recordStatus(workspaceRoot, filePath, 'open', state.md5)
}

/** Keep done (update md5_at_done to current md5) */
export async function keepDone(workspaceRoot: string, filePath: string): Promise<LeaveEntry> {
  const state = await fileState(workspaceRoot, filePath)
  if (state === null) throw new Error(`File not found in the repository: ${filePath}`)

  return recordStatus(workspaceRoot, filePath, 'done', state.md5)
}

/** Scan the repository and return all tracked files with current state */
export async function scanWorkspace(workspaceRoot: string): Promise<LeaveEntry[]> {
  const entries = readEntries(workspaceRoot)
  const entryMap = new Map(entries.map((e) => [e.path, e]))

  const repo = gitRepo(workspaceRoot)
  const trackedFiles = await trackedPaths(repo)
  const mtime = Date.parse(await lastCommitTime(repo))
  const fileMtime = Number.isFinite(mtime) ? mtime : 0

  const result: LeaveEntry[] = []

  // The content of every tracked file is read in one process, not one per file.
  const contents = await readBlobs(repo, trackedFiles.map((file) => file.oid))

  for (const file of trackedFiles) {
    const existing = entryMap.get(file.path)
    const content = contents.get(file.oid)
    if (content === undefined) throw new Error(`The blob of ${file.path} is missing in the repository`)
    const currentMd5 = computeMd5(content)
    const now = new Date().toISOString()
    // The marker in the file decides whether the file is done. The database only
    // holds the hash that tells a modified file from an untouched one.
    const markerDone = isDoneContent(content.toString('utf8'))

    if (existing) {
      const changed = existing.md5_at_done !== undefined && currentMd5 !== existing.md5_at_done
      const status: LeaveStatus = markerDone ? (changed ? 'modified' : 'done') : 'open'
      const entry: LeaveEntry = {
        ...existing,
        status,
        md5: currentMd5,
        size: file.size,
        mtime: fileMtime,
      }
      result.push(entry)
    } else {
      const entry: LeaveEntry = {
        path: file.path,
        status: markerDone ? 'done' : 'open',
        md5: currentMd5,
        created_at: now,
        size: file.size,
        mtime: fileMtime,
      }
      result.push(entry)
    }
  }

  writeEntries(workspaceRoot, new Map(result.map((entry) => [entry.path, entry])))

  return result
}

/** Every tracked file of the repository, relative to the workspace root. */
async function trackedPaths(repo: GitRepo): Promise<{ path: string; oid: string; size: number }[]> {
  const results: { path: string; oid: string; size: number }[] = []

  for (const entry of await listTreeRecursive(repo, 'HEAD', '')) {
    if (entry.type !== 'blob' || entry.mode === '120000') continue
    const ext = path.extname(entry.path).toLowerCase()
    if (!TRACKED_EXTENSIONS.includes(ext)) continue
    results.push({ path: entry.path, oid: entry.oid, size: entry.size })
  }

  return results
}

/** Get status summary for all tracked files */
export async function getStatusMap(workspaceRoot: string): Promise<Map<string, LeaveStatus>> {
  const entries = await scanWorkspace(workspaceRoot)
  return new Map(entries.map((e) => [e.path, e.status]))
}
