import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { loadConfig } from '@/lib/git/config'
import { enqueueCommit } from '@/lib/git/queue'
import { runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject } from '@/lib/security'
import { realInside, resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * Delete a file or directory.
 * DELETE /api/fs/delete
 * Body: { path }
 */
export async function DELETE(request: NextRequest) {
  let repo: GitRepo | null = null
  let gitPath = ''
  let fullPath: string | undefined
  let mutating = false

  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { path: filePath } = body
    if (typeof filePath !== 'string' || !filePath) {
      return NextResponse.json({ error: 'path required' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    repo = loadConfig().kind === 'gitlab' ? { dir: workspaceRoot, env: process.env } : null

    const lexicalPath = resolveInside(workspaceRoot, filePath)
    if (lexicalPath === path.resolve(workspaceRoot)) {
      return NextResponse.json({ error: 'Cannot delete root workspace directory' }, { status: 400 })
    }

    fullPath = realInside(workspaceRoot, filePath)
    if (fullPath === fs.realpathSync(workspaceRoot)) {
      return NextResponse.json({ error: 'Cannot delete root workspace directory' }, { status: 400 })
    }
    gitPath = path.relative(path.resolve(workspaceRoot), fullPath).split(path.sep).join('/')
    if (repo !== null) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: 'Path not found', path: filePath }, { status: 404 })
    }

    const stats = fs.lstatSync(fullPath)
    mutating = true
    if (stats.isDirectory() && !stats.isSymbolicLink()) {
      fs.rmSync(fullPath, { recursive: true, force: true })
    } else {
      fs.unlinkSync(fullPath)
    }

    if (repo !== null) {
      const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
      const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
      if (changed.length > 0) await enqueueCommit(repo, changed, `fs: delete ${filePath}`)
    }

    return NextResponse.json({
      success: true,
      path: filePath,
      type: stats.isDirectory() ? 'directory' : 'file',
    })
  } catch (error) {
    if (mutating && repo !== null) {
      await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
      await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/fs/delete:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
