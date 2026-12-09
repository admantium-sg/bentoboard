import 'server-only'
import path from 'node:path'

import { isTicketFilename, ticketIdFromFilename } from '../parsers/ticketParser'
import { baseGitEnv, listTree, listTreeRecursive, readBlob, runGit, type GitRepo } from './repo'

export interface TicketFile {
  relativePath: string
  filename: string
  content: string
  modifiedAt: string
}

function gitRepo(workspaceRoot: string): GitRepo {
  return { dir: workspaceRoot, env: baseGitEnv() }
}

/** List ticket markdown under a workspace-relative directory from HEAD. */
export async function ticketFiles(workspaceRoot: string, relativeDir: string): Promise<TicketFile[]> {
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

export interface TicketHit {
  /** Absolute path of the ticket in the working copy. */
  filePath: string
  /** Path of the ticket inside the repository. */
  gitPath: string
  /** Phase folder the ticket sits in. */
  phase: string
  filename: string
  content: string
}

/**
 * Find a ticket by its id in HEAD.
 * The working copy path is derived from the repository path.
 */
export async function findTicketFile(
  workspaceRoot: string,
  relativeDir: string,
  ticketId: string
): Promise<TicketHit | null> {
  const files = await ticketFiles(workspaceRoot, relativeDir)
  const match = files.find((file) => ticketIdFromFilename(file.filename) === ticketId)
  if (match === undefined) return null

  return {
    filePath: path.join(workspaceRoot, relativeDir, match.relativePath),
    gitPath: `${relativeDir}/${match.relativePath}`,
    phase: match.relativePath.split('/')[0] ?? '',
    filename: match.filename,
    content: match.content,
  }
}

/** Check whether a directory exists in HEAD, without materializing it. */
export async function ticketDirectoryExists(workspaceRoot: string, relativeDir: string): Promise<boolean> {
  try {
    return (await listTree(gitRepo(workspaceRoot), 'HEAD', relativeDir)).length > 0
  } catch {
    return false
  }
}

/** List the immediate subdirectory names from HEAD. */
export async function subdirectoryNames(
  workspaceRoot: string,
  relativeDir: string
): Promise<string[]> {
  const repo = gitRepo(workspaceRoot)
  try {
    const entries = await listTree(repo, `HEAD:${relativeDir}`, '')
    return entries
      .filter((entry) => entry.type === 'tree')
      .map((entry) => entry.path)
      .filter((name) => !name.includes('/'))
  } catch {
    return []
  }
}

/** Count ticket files per phase folder from HEAD. */
export async function phaseTicketCounts(
  workspaceRoot: string,
  relativeDir: string
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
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
