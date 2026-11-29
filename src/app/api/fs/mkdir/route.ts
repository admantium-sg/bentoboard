import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { loadConfig } from '@/lib/git/config'
import { runSerialized } from '@/lib/git/queue'
import { commitPaths, runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject } from '@/lib/security'
import { gitPathFor, realInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

/**
 * Create a new directory.
 * POST /api/fs/mkdir
 * Body: { path }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { path: dirPath } = body
    if (typeof dirPath !== 'string' || !dirPath) {
      return NextResponse.json({ error: 'path required' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo | null = loadConfig().kind === 'github'
      ? { dir: workspaceRoot, env: process.env }
      : null
    const fullPath = realInside(workspaceRoot, dirPath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    return await runSerialized(workspaceRoot, async () => {
      let mutating = false
      try {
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
          if (changed.length > 0) await commitPaths(repo, changed, `fs: mkdir ${dirPath}`)
        }

        return NextResponse.json({ success: true, path: dirPath })
      } catch (error) {
        if (mutating && repo !== null) {
          await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
          fs.rmSync(fullPath, { recursive: true, force: true })
        }
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/fs/mkdir:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
