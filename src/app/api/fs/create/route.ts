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
 * Create a new file without overwriting an existing one.
 * POST /api/fs/create
 * Body: { path, content?, extension? }
 */
export async function POST(request: NextRequest) {
  let repo: GitRepo | null = null
  let gitPath = ''
  let fullPath: string | undefined
  let mutating = false

  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { path: filePath, content = '', extension = '.md' } = body
    if (typeof filePath !== 'string' || typeof content !== 'string' || typeof extension !== 'string') {
      return NextResponse.json({ error: 'path, content and extension must be strings' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    repo = loadConfig().kind === 'gitlab' ? { dir: workspaceRoot, env: process.env } : null
    fullPath = realInside(workspaceRoot, filePath)
    gitPath = path.relative(path.resolve(workspaceRoot), fullPath).split(path.sep).join('/')
    if (repo !== null) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
    if (fs.existsSync(fullPath)) {
      return NextResponse.json({ error: 'File already exists', path: filePath }, { status: 409 })
    }

    const dir = path.dirname(fullPath)
    mutating = true
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(fullPath, content, { encoding: 'utf8', flag: 'wx' })

    if (repo !== null) {
      const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
      const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
      if (changed.length > 0) await enqueueCommit(repo, changed, `fs: create ${filePath}`)
    }

    const stats = fs.statSync(fullPath)
    return NextResponse.json({
      success: true,
      path: filePath,
      modifiedAt: stats.mtime.toISOString(),
    })
  } catch (error) {
    if (mutating && repo !== null && fullPath !== undefined) {
      await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
      fs.rmSync(fullPath, { force: true })
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/fs/create:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
