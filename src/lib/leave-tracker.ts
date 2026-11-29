/**
 * Leave File Tracker - JSON Lines DB
 * Server-only module - do not import from client components
 */

import 'server-only'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

const DB_FILE = '.leave-db.jsonl'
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

function getDbPath(workspaceRoot: string): string {
  return path.join(workspaceRoot, DB_FILE)
}

function computeMd5(content: string): string {
  return crypto.createHash('md5').update(content, 'utf-8').digest('hex')
}

function computeFileMd5(fullPath: string): string {
  const content = fs.readFileSync(fullPath, 'utf-8')
  return computeMd5(content)
}

function fileStat(fullPath: string): { size: number; mtime: number } {
  const stats = fs.statSync(fullPath)
  return { size: stats.size, mtime: stats.mtimeMs }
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

/** Mark a file as done */
export function markDone(workspaceRoot: string, filePath: string): LeaveEntry {
  const fullPath = path.join(workspaceRoot, filePath)
  const md5 = computeFileMd5(fullPath)
  const now = new Date().toISOString()

  const entry: LeaveEntry = {
    path: filePath,
    status: 'done',
    md5,
    created_at: now,
    done_at: now,
    md5_at_done: md5,
    ...fileStat(fullPath),
  }

  upsertEntry(workspaceRoot, entry)
  return entry
}

/** Reopen a file (mark as open) */
export function markOpen(workspaceRoot: string, filePath: string): LeaveEntry {
  const fullPath = path.join(workspaceRoot, filePath)
  const md5 = computeFileMd5(fullPath)
  const now = new Date().toISOString()

  const entry: LeaveEntry = {
    path: filePath,
    status: 'open',
    md5,
    created_at: now,
    ...fileStat(fullPath),
  }

  upsertEntry(workspaceRoot, entry)
  return entry
}

/** Keep done (update md5_at_done to current md5) */
export function keepDone(workspaceRoot: string, filePath: string): LeaveEntry {
  const fullPath = path.join(workspaceRoot, filePath)
  const md5 = computeFileMd5(fullPath)
  const now = new Date().toISOString()

  const entry: LeaveEntry = {
    path: filePath,
    status: 'done',
    md5,
    created_at: now,
    done_at: now,
    md5_at_done: md5,
    ...fileStat(fullPath),
  }

  upsertEntry(workspaceRoot, entry)
  return entry
}

/** Scan workspace and return all tracked files with current state */
export function scanWorkspace(workspaceRoot: string): LeaveEntry[] {
  const entries = readEntries(workspaceRoot)
  const entryMap = new Map(entries.map((e) => [e.path, e]))

  const trackedFiles = walkDir(workspaceRoot, '')

  const result: LeaveEntry[] = []
  const changed: LeaveEntry[] = []

  for (const filePath of trackedFiles) {
    const fullPath = path.join(workspaceRoot, filePath)
    const existing = entryMap.get(filePath)
    const stat = fileStat(fullPath)

    // A file whose size and modification time are unchanged cannot have changed its
    // content, so its hash is reused instead of read again.
    const unchanged = existing !== undefined
      && existing.size === stat.size
      && existing.mtime === stat.mtime
    const currentMd5 = unchanged ? existing.md5 : computeFileMd5(fullPath)
    const now = new Date().toISOString()

    if (existing) {
      const matchesDone = existing.md5_at_done !== undefined && currentMd5 === existing.md5_at_done
      const modified = !matchesDone && existing.status === 'done'
      const entry: LeaveEntry = {
        ...existing,
        status: matchesDone ? 'done' : modified ? 'modified' : existing.status,
        md5: currentMd5,
        size: stat.size,
        mtime: stat.mtime,
      }
      result.push(entry)
      if (!unchanged) changed.push(entry)
    } else {
      const entry: LeaveEntry = {
        path: filePath,
        status: 'open',
        md5: currentMd5,
        created_at: now,
        size: stat.size,
        mtime: stat.mtime,
      }
      result.push(entry)
      changed.push(entry)
    }
  }

  // Keep the stored snapshot current so the next scan can skip hashing again.
  if (changed.length > 0) {
    const byPath = new Map(readEntries(workspaceRoot).map((item) => [item.path, item]))
    for (const entry of changed) {
      const existing = byPath.get(entry.path)
      byPath.set(entry.path, { ...entry, created_at: existing?.created_at ?? entry.created_at })
    }
    writeEntries(workspaceRoot, byPath)
  }

  return result
}

/** Recursively walk directory and return relative paths of tracked files */
function walkDir(dir: string, relativeBase: string): string[] {
  const results: string[] = []

  if (!fs.existsSync(dir)) return results

  const entries = fs.readdirSync(dir, { withFileTypes: true })

  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    if (entry.name === DB_FILE) continue // skip the DB file itself

    const relPath = relativeBase ? `${relativeBase}/${entry.name}` : entry.name

    if (entry.isDirectory()) {
      results.push(...walkDir(path.join(dir, entry.name), relPath))
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase()
      if (TRACKED_EXTENSIONS.includes(ext)) {
        results.push(relPath)
      }
    }
  }

  return results
}

/** Get status summary for all tracked files */
export function getStatusMap(workspaceRoot: string): Map<string, LeaveStatus> {
  const entries = scanWorkspace(workspaceRoot)
  return new Map(entries.map((e) => [e.path, e.status]))
}
