import 'server-only'
import path from 'node:path'

import { BOARD_ROOT } from '../board'
import { isPhase } from '../phases'
import type { KanbanPhase, KanbanTicket } from '../types'
import { isTicketFilename, parseTicketMarkdown, ticketIdFromFilename } from '../parsers/ticketParser'
import { baseGitEnv, lastCommitDates, lastCommitTime, listTree, listTreeRecursive, readBlobs, runGit, type GitRepo, type TreeEntry } from './repo'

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

  const entries = (await listTreeRecursive(repo, 'HEAD', relativeDir)).filter(
    (entry) =>
      entry.type === 'blob' &&
      entry.mode !== '120000' &&
      entry.path.endsWith('.md') &&
      isTicketFilename(path.posix.basename(entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path)),
  )
  // The content of every ticket is read in one process, not one per ticket.
  const contents = await readBlobs(repo, entries.map((entry) => entry.oid))

  for (const entry of entries) {
    const relativePath = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path
    const content = contents.get(entry.oid)
    if (content === undefined) throw new Error(`The blob of ${entry.path} is missing in the repository`)
    files.push({
      relativePath,
      filename: path.posix.basename(relativePath),
      content: content.toString('utf8'),
      modifiedAt: times.get(entry.path) ?? fallbackTime,
    })
  }
  return files
}

/**
 * The tickets of one phase folder of a project, read from HEAD.
 *
 * The tickets carry their metadata and their content, so the lane can be
 * ordered by the rank of the cards and a rank can be written back.
 * The `entries` of the phase folder can be passed in when the caller has
 * listed them already.
 */
export async function laneTickets(
  repo: GitRepo,
  project: string,
  phase: KanbanPhase,
  entries?: TreeEntry[]
): Promise<LaneTicket[]> {
  if (!isPhase(phase)) return []
  const relativeDir = `${BOARD_ROOT}/${project}`
  const list = entries ?? (await listTree(repo, `HEAD:${relativeDir}/${phase}`, '').catch(() => []))
  const dates = await lastCommitDates(repo, `${relativeDir}/${phase}`)
  const fallback = await lastCommitTime(repo)
  const tickets: LaneTicket[] = []

  const cards = list.filter(
    (entry) =>
      entry.type === 'blob' &&
      entry.mode !== '120000' &&
      isTicketFilename(path.posix.basename(entry.path)),
  )
  // The content of every card is read in one process, not one per card.
  const contents = await readBlobs(repo, cards.map((entry) => entry.oid))

  for (const entry of cards) {
    const filename = path.posix.basename(entry.path)
    const content = contents.get(entry.oid)
    if (content === undefined) throw new Error(`The blob of ${entry.path} is missing in the repository`)
    const filePath = path.join(repo.dir, relativeDir, phase, filename)
    const text = content.toString('utf8')
    const parsed = parseTicketMarkdown(text, filePath, {
      phase,
      project,
      modifiedAt: dates.get(entry.path) ?? fallback,
    })
    if (parsed.ticket) tickets.push({ ...parsed.ticket, content: text })
  }
  return tickets
}

export interface LaneTicket extends KanbanTicket {
  /** The markdown of the ticket, as it is in HEAD. */
  content: string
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
