import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { BOARD_ROOT, HORIZONS_FILE } from '@/lib/board'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headFile, readBlob, runGit, type GitRepo } from '@/lib/git/repo'
import { listProjects } from '@/lib/git/project-source'
import { ticketFiles } from '@/lib/git/ticket-source'
import {
  addHorizon,
  HorizonRegistryError,
  horizonsFileContent,
  isValidHorizonName,
  moveHorizon,
  parseHorizons,
  registryError,
  removeHorizon,
  renameHorizon,
  renameHorizonWithBoth,
  setTicketHorizon,
  ticketHorizon,
} from '@/lib/horizon'
import { parseTicketMarkdown } from '@/lib/parsers/ticketParser'
import { isPhase } from '@/lib/phases'
import { gitPathFor, uuidTempPath, unsafePathStatus } from '@/lib/path-guard'
import { readJsonObject } from '@/lib/security'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

interface HorizonTicket {
  id: string
  project: string
  phase: string
  title: string
  /** The horizon of the ticket — the key of its frontmatter. */
  horizon: string
}

interface HorizonInfo {
  name: string
  tickets: HorizonTicket[]
}

/**
 * The registry of the horizons of the workspace.
 *
 * The file of the working copy is the truth of a write: a registry that a user
 * changed without committing keeps its change. A workspace whose working copy
 * does not hold the file (a fresh clone) reads it from HEAD.
 *
 * A workspace without the file holds no horizon — the file is created with the
 * first write.
 */
async function readRegistry(repo: GitRepo, workspaceRoot: string): Promise<{ names: string[]; content: string }> {
  const filePath = path.join(workspaceRoot, HORIZONS_FILE)
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf-8')
    const reason = registryError(content)
    if (reason !== null) throw new HorizonRegistryError(reason)
    return { names: parseHorizons(content), content }
  }

  const file = await headFile(repo, HORIZONS_FILE)
  if (file === null) return { names: [], content: '' }
  try {
    const content = await readBlob(repo, file.oid)
    const reason = registryError(content)
    if (reason !== null) throw new HorizonRegistryError(reason)
    return { names: parseHorizons(content), content }
  } catch (error) {
    if (error instanceof HorizonRegistryError) throw error
    return { names: [], content: '' }
  }
}

/**
 * The tickets that carry a horizon, read from HEAD.
 *
 * The membership of a ticket is the `horizon` key of its frontmatter — the
 * tickets of every board are read, a horizon crosses the boards.
 */
async function readMembers(repo: GitRepo, workspaceRoot: string): Promise<HorizonTicket[]> {
  const members: HorizonTicket[] = []

  for (const source of await listProjects(repo, workspaceRoot)) {
    const files = await ticketFiles(workspaceRoot, `${BOARD_ROOT}/${source.slug}`)
    for (const file of files) {
      const horizon = ticketHorizon(file.content)
      if (horizon === null) continue

      const phase = file.relativePath.split('/')[0] ?? ''
      const filePath = path.join(workspaceRoot, BOARD_ROOT, source.slug, file.relativePath)
      const parsed = parseTicketMarkdown(file.content, filePath, {
        phase: isPhase(phase) ? phase : undefined,
        project: source.slug,
      })
      if (parsed.ticket === undefined) continue

      members.push({
        id: parsed.ticket.id,
        project: source.slug,
        phase,
        title: parsed.ticket.title,
        horizon,
      })
    }
  }
  return members
}

/**
 * The horizons of the workspace with their members.
 * GET /api/kanban/horizons
 */
export async function GET(request: NextRequest) {
  try {
    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo = workspace.repo

    // The read waits for a write of the workspace that is running: a rename
    // writes the registry and the member files, and a read in between would
    // see the new names with the old members.
    const horizons = await runSerialized(workspaceRoot, async () => {
      const { names } = await readRegistry(repo, workspaceRoot)
      const members = await readMembers(repo, workspaceRoot)

      return names.map((name) => ({
        name,
        tickets: members.filter((member) => member.horizon === name),
      }))
    })

    return NextResponse.json({ horizons })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) return httpErrorResponse(error)
    if (error instanceof HorizonRegistryError) {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    console.error('Error in GET /api/kanban/horizons:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * The horizons of the workspace: create, rename, remove and reorder.
 * POST /api/kanban/horizons
 * Body: { action: 'create' | 'rename' | 'remove' | 'reorder', name, newName?, index? }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const action = body.action
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!isValidHorizonName(name)) {
      return NextResponse.json({ error: 'A valid horizon name is required' }, { status: 400 })
    }

    const newName = typeof body.newName === 'string' ? body.newName.trim() : ''
    if (action === 'rename' && !isValidHorizonName(newName)) {
      return NextResponse.json({ error: 'A valid horizon name is required' }, { status: 400 })
    }
    const index = body.index
    if (action === 'reorder' && (typeof index !== 'number' || !Number.isFinite(index) || index < 0)) {
      return NextResponse.json({ error: 'A valid index is required' }, { status: 400 })
    }
    const targetIndex = typeof index === 'number' ? index : 0

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo = workspace.repo

    return await runSerialized(workspaceRoot, async () => {
      const registry = await readRegistry(repo, workspaceRoot)
      const names = registry.names

      let next: string[]
      let message = ''

      if (action === 'create') {
        if (names.includes(name)) {
          return NextResponse.json({ error: 'The horizon already exists' }, { status: 409 })
        }
        next = addHorizon(names, name)
        message = `feat(kanban): create the horizon ${name}`
      } else if (action === 'rename') {
        if (!names.includes(name)) {
          return NextResponse.json({ error: 'Horizon not found' }, { status: 404 })
        }
        if (names.includes(newName)) {
          return NextResponse.json({ error: 'The horizon already exists' }, { status: 409 })
        }
        next = renameHorizon(names, name, newName)
        message = `feat(kanban): rename the horizon ${name} to ${newName}`
      } else if (action === 'remove') {
        if (!names.includes(name)) {
          return NextResponse.json({ error: 'Horizon not found' }, { status: 404 })
        }
        next = removeHorizon(names, name)
        message = `feat(kanban): remove the horizon ${name}`
      } else if (action === 'reorder') {
        if (!names.includes(name)) {
          return NextResponse.json({ error: 'Horizon not found' }, { status: 404 })
        }
        next = moveHorizon(names, name, targetIndex)
        message = `feat(kanban): reorder the horizons`
      } else {
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
      }

      // The registry of the horizons and the members of a horizon are written
      // as one transaction as far as it can be: a step that fails restores the
      // files it changed — the registry and the members, in both directions.
      //
      // The order of the writes leaves no ticket that names a horizon the
      // registry does not carry: a rename writes the registry first and puts
      // the old name next to the new one, so a ticket of the old horizon stays
      // covered while the members are written; a remove writes the members
      // first, so a ticket of the removed horizon names nothing while the
      // registry still carries it. A horizon without a member is the lesser
      // evil.
      const registryPath = path.join(workspaceRoot, HORIZONS_FILE)
      // The content of the registry before the write: the file goes back to it
      // when a step of the write fails.
      const registryExisted = fs.existsSync(registryPath)
      const previousRegistry = registry.content
      const memberPaths: string[] = []
      const restoreMembers: Array<{ filePath: string; content: string }> = []
      let registryChanged = false

      try {
        if (action === 'rename') {
          // The new name enters the registry before the members are written and
          // the old name stands next to it: a ticket never names a horizon that
          // the registry does not carry.
          writeAtomic(registryPath, horizonsFileContent(renameHorizonWithBoth(names, name, newName), previousRegistry))
          registryChanged = true
        }

        // The tickets of a horizon that is renamed or removed: the key of every
        // member is written again — the file is read at the moment of the write,
        // so a file that changed in the meantime keeps the change of the user.
        if (action === 'rename' || action === 'remove') {
          const written = await writeMembers(
            repo,
            workspaceRoot,
            name,
            action === 'rename' ? newName : null,
            restoreMembers
          )
          memberPaths.push(...written)
        }

        // The registry of the horizons.
        writeAtomic(registryPath, horizonsFileContent(next, previousRegistry))
        registryChanged = true
      } catch (error) {
        // A step of the write failed: the files it changed go back to the
        // content they had, so the registry and the tickets do not drift apart.
        // A restore that fails does not stop the other restores, and the error
        // of the failed step is the one that is reported.
        //
        // The members go back first: a ticket that names the old horizon again
        // is covered by the registry as long as it carries the old name.
        //
        // The rollback covers a failed write, not a crash between two writes.
        for (const file of restoreMembers) {
          try {
            writeAtomic(file.filePath, file.content)
          } catch (restoreError) {
            console.error('The write of a horizon could not be restored:', restoreError)
          }
        }
        if (registryChanged) {
          try {
            if (registryExisted) writeAtomic(registryPath, previousRegistry)
            else fs.rmSync(registryPath, { force: true })
          } catch (restoreError) {
            console.error('The registry of the horizons could not be restored:', restoreError)
          }
        }
        throw error
      }

      const gitPaths = [gitPathFor(workspaceRoot, registryPath), ...memberPaths]
      const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', ...gitPaths])
      const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
      if (changed.length > 0) {
        await commitAndPublish(workspace, changed, message)
      }

      // The list is read again after the write, so the answer carries the
      // members of every horizon as they are now.
      const after = await readRegistry(repo, workspaceRoot)
      const afterMembers = await readMembers(repo, workspaceRoot)
      const horizons: HorizonInfo[] = after.names.map((entry) => ({
        name: entry,
        tickets: afterMembers.filter((member) => member.horizon === entry),
      }))
      return NextResponse.json({ success: true, horizons })
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) return httpErrorResponse(error)
    if (error instanceof HorizonRegistryError) {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    console.error('Error in POST /api/kanban/horizons:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** Write a file of the workspace without a half-written file in the working copy. */
function writeAtomic(filePath: string, content: string): void {
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  const tempPath = uuidTempPath(dir, path.basename(filePath))
  try {
    fs.writeFileSync(tempPath, content, 'utf-8')
    fs.renameSync(tempPath, filePath)
  } catch (error) {
    fs.rmSync(tempPath, { force: true })
    throw error
  }
}

/**
 * Write the horizon of every member of a horizon.
 *
 * The file of a member is read at the moment of the write, so a change of the
 * user that is not committed yet stays in the file. The git paths of the files
 * that changed come back, the content of every written file is collected in
 * `restore`, so a failed step of the write can put them back — a member that
 * cannot be written leaves the members before it written, so they are put back
 * as well.
 */
async function writeMembers(
  repo: GitRepo,
  workspaceRoot: string,
  name: string,
  horizon: string | null,
  restore: Array<{ filePath: string; content: string }>
): Promise<string[]> {
  const written: string[] = []

  for (const source of await listProjects(repo, workspaceRoot)) {
    const files = await ticketFiles(workspaceRoot, `${BOARD_ROOT}/${source.slug}`)
    for (const file of files) {
      const filePath = path.join(workspaceRoot, BOARD_ROOT, source.slug, file.relativePath)
      // The file of the working copy is the truth — it can carry a change of
      // the user that is not committed yet.
      const current = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : file.content
      if (ticketHorizon(current) !== name) continue

      const updated = setTicketHorizon(current, horizon)
      if (updated === current) continue

      writeAtomic(filePath, updated)
      written.push(gitPathFor(workspaceRoot, filePath))
      restore.push({ filePath, content: current })
    }
  }
  return written
}
