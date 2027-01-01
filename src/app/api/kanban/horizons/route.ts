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
import type { TicketTask } from '@/lib/types'
import { gitPathFor, uuidTempPath, unsafePathStatus } from '@/lib/path-guard'
import { readJsonObject } from '@/lib/security'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

interface HorizonTicket {
  id: string
  project: string
  phase: string
  title: string
  horizon: string
  description: string
  tasks: TicketTask[]
}

interface HorizonInfo {
  name: string
  tickets: HorizonTicket[]
}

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
        description: parsed.ticket.description,
        tasks: parsed.ticket.tasks,
      })
    }
  }
  return members
}

export async function GET(request: NextRequest) {
  try {
    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo = workspace.repo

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

      const registryPath = path.join(workspaceRoot, HORIZONS_FILE)
      const registryExisted = fs.existsSync(registryPath)
      const previousRegistry = registry.content
      const memberPaths: string[] = []
      const restoreMembers: Array<{ filePath: string; content: string }> = []
      let registryChanged = false

      try {
        if (action === 'rename') {
          writeAtomic(registryPath, horizonsFileContent(renameHorizonWithBoth(names, name, newName), previousRegistry))
          registryChanged = true
        }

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

        writeAtomic(registryPath, horizonsFileContent(next, previousRegistry))
        registryChanged = true
      } catch (error) {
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
