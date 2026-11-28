import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { loadConfig } from '@/lib/git/config'
import { enqueueCommit } from '@/lib/git/queue'
import { runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject } from '@/lib/security'
import { realInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * Create a new directory.
 * POST /api/fs/mkdir
 * Body: { path }
 */
export async function POST(request: NextRequest) {
  let repo: GitRepo | null = null
  let gitPath = ''
  let fullPath: string | undefined
  let mutating = false

  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { path: dirPath } = body
    if (typeof dirPath !== 'string' || !dirPath) {
      return NextResponse.json({ error: 'path required' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    repo = loadConfig().kind === 'gitlab' ? { dir: workspaceRoot, env: process.env } : null
    fullPath = realInside(workspaceRoot, dirPath)
    gitPath = path.relative(path.resolve(workspaceRoot), fullPath).split(path.sep).join('/')
    if (repo !== null) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
    if (fs.existsSync(fullPath)) {
      return NextResponse.json({ error: 'Directory already exists', path: dirPath }, { status: 409 })
    }

    const keepPath = repo === null ? null : path.posix.join(gitPath, '.gitkeep')
    mutating = true
    fs.mkdirSync(fullPath, { recursive: true })
    if (repo !== null && keepPath !== null) fs.writeFileSync(path.join(fullPath, '.gitkeep'), '')

    if (repo !== null && keepPath !== null) {
      const status = await runGit(repo, ['status', '--porcelain', '-z', '--', keepPath])
      const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
      if (changed.length > 0) await enqueueCommit(repo, changed, `fs: mkdir ${dirPath}`)
    }

    return NextResponse.json({ success: true, path: dirPath })
  } catch (error) {
    if (mutating && repo !== null && fullPath !== undefined) {
      await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
      fs.rmSync(fullPath, { recursive: true, force: true })
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/fs/mkdir:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
