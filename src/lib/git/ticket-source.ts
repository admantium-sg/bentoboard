import 'server-only'
import fs from 'node:fs'
import path from 'node:path'

import { loadConfig } from './config'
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
  const modifiedAt = (await runGit(repo, ['log', '-1', '--format=%cI', 'HEAD'])).trim()
  const prefix = `${relativeDir}/`
  const files: TicketFile[] = []

  for (const entry of await listTreeRecursive(repo, 'HEAD', relativeDir)) {
    if (entry.type !== 'blob' || entry.mode === '120000' || !entry.path.endsWith('.md')) continue
    const relativePath = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path
    files.push({
      relativePath,
      filename: path.posix.basename(relativePath),
      content: await readBlob(repo, entry.oid),
      modifiedAt,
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
