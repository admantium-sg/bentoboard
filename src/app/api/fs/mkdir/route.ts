import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headHasPath, runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject } from '@/lib/security'
import { gitPathFor, realInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

/**
 * Create a new directory — the File Explorer and the Research view use it.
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

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, dirPath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    return await runSerialized(workspaceRoot, async () => {
      let mutating = false
      try {
        await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
        if (fs.existsSync(fullPath) || (await headHasPath(repo, gitPath))) {
          return NextResponse.json({ error: 'Directory already exists', path: dirPath }, { status: 409 })
        }

        const keepPath = path.posix.join(gitPath, '.gitkeep')
        mutating = true
        fs.mkdirSync(fullPath, { recursive: true })
        fs.writeFileSync(path.join(fullPath, '.gitkeep'), '')

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--', keepPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) await commitAndPublish(workspace, changed, `fs: mkdir ${dirPath}`)

        return NextResponse.json({ success: true, path: dirPath })
      } catch (error) {
        if (mutating) {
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
      return httpErrorResponse(error)
    }
    console.error('Error in /api/fs/mkdir:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
