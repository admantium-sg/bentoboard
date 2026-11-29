import 'server-only'
import fs from 'node:fs'
import path from 'node:path'

import { loadConfig } from './config'
import { isTicketFilename } from '../parsers/ticketParser'
import { listTree, listTreeRecursive, readBlob, runGit, type GitRepo } from './repo'

export interface TicketFile {
  relativePath: string
  filename: string
  content: string
  modifiedAt: string
}

function localTicketFiles(dir: string): TicketFile[] {
  if (!fs.existsSync(dir)) return []

  const files: TicketFile[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    for (const file of fs.readdirSync(path.join(dir, entry.name), { withFileTypes: true })) {
      if (!file.isFile() || file.isSymbolicLink() || !file.name.endsWith('.md')) continue
      if (!isTicketFilename(file.name)) continue
      const fullPath = path.join(dir, entry.name, file.name)
      files.push({
        relativePath: `${entry.name}/${file.name}`,
        filename: file.name,
        content: fs.readFileSync(fullPath, 'utf-8'),
        modifiedAt: fs.statSync(fullPath).mtime.toISOString(),
      })
    }
  }
  return files
}

function gitRepo(workspaceRoot: string): GitRepo {
  return { dir: workspaceRoot, env: process.env }
}

/** List ticket markdown under a workspace-relative directory from HEAD or the working tree. */
export async function ticketFiles(workspaceRoot: string, relativeDir: string): Promise<TicketFile[]> {
  if (loadConfig().kind === 'local') return localTicketFiles(path.join(workspaceRoot, relativeDir))

  const repo = gitRepo(workspaceRoot)
  const fallbackTime = (await runGit(repo, ['log', '-1', '--format=%cI', 'HEAD'])).trim()
  const times = new Map<string, string>()
  let commitTime = ''
  for (const line of (await runGit(repo, ['log', '--name-only', '--format=%cI', 'HEAD'])).split('\n')) {
    const trimmed = line.trim()
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
      commitTime = trimmed
    } else if (trimmed !== '' && commitTime !== '') {
      times.set(trimmed, commitTime)
    }
  }
  const prefix = `${relativeDir}/`
  const files: TicketFile[] = []

  for (const entry of await listTreeRecursive(repo, 'HEAD', relativeDir)) {
    if (entry.type !== 'blob' || entry.mode === '120000' || !entry.path.endsWith('.md')) continue
    const relativePath = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path
    if (!isTicketFilename(path.posix.basename(relativePath))) continue
    files.push({
      relativePath,
      filename: path.posix.basename(relativePath),
      content: await readBlob(repo, entry.oid),
      modifiedAt: times.get(entry.path) ?? fallbackTime,
    })
  }
  return files
}

/** Check whether a directory exists in HEAD or on disk, without materializing it. */
export async function ticketDirectoryExists(workspaceRoot: string, relativeDir: string): Promise<boolean> {
  if (loadConfig().kind === 'local') return fs.existsSync(path.join(workspaceRoot, relativeDir))

  try {
    return (await listTree(gitRepo(workspaceRoot), 'HEAD', relativeDir)).length > 0
  } catch {
    return false
  }
}

/** List the immediate subdirectory names of a workspace-relative directory. */
export async function subdirectoryNames(
  workspaceRoot: string,
  relativeDir: string
): Promise<string[]> {
  if (loadConfig().kind === 'local') {
    const dir = path.join(workspaceRoot, relativeDir)
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
      .map((entry) => entry.name)
  }

  const repo = gitRepo(workspaceRoot)
  try {
    const output = await runGit(repo, ['ls-tree', `HEAD:${relativeDir}`])
    return output
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => line.slice(line.indexOf('\t') + 1))
      .filter((name) => !name.includes('/'))
  } catch {
    return []
  }
}

/** Count ticket files per phase folder under a workspace-relative directory. */
export async function phaseTicketCounts(
  workspaceRoot: string,
  relativeDir: string
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}

  if (loadConfig().kind === 'local') {
    const dir = path.join(workspaceRoot, relativeDir)
    if (!fs.existsSync(dir)) return counts
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue
      let count = 0
      for (const file of fs.readdirSync(path.join(dir, entry.name), { withFileTypes: true })) {
        if (!file.isFile() || file.isSymbolicLink()) continue
        if (!file.name.endsWith('.md') || !isTicketFilename(file.name)) continue
        count++
      }
      counts[entry.name] = count
    }
    return counts
  }

  const repo = gitRepo(workspaceRoot)
  for (const entry of await listTreeRecursive(repo, 'HEAD', relativeDir)) {
    if (entry.type !== 'blob' || entry.mode === '120000' || !entry.path.endsWith('.md')) continue
    const relativePath = entry.path.startsWith(`${relativeDir}/`)
      ? entry.path.slice(relativeDir.length + 1)
      : entry.path
    if (!isTicketFilename(path.posix.basename(relativePath))) continue
    const phase = relativePath.split('/')[0]
    if (phase === undefined || phase === '') continue
    counts[phase] = (counts[phase] ?? 0) + 1
  }
  return counts
}
