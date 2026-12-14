import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headHasPath, runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject } from '@/lib/security'
import { MAX_FILE_SIZE } from '@/lib/file-size'
import { gitPathFor, realInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

/**
 * Create a new file without overwriting an existing one.
 * POST /api/fs/file
 * Body: { path, content? }
 *
 * The File Explorer and the Research view create their files here.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { path: filePath, content = '' } = body
    if (typeof filePath !== 'string' || typeof content !== 'string') {
      return NextResponse.json({ error: 'path and content must be strings' }, { status: 400 })
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'Content too large', maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, filePath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    return await runSerialized(workspaceRoot, async () => {
      let owned = false
      try {
        await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
        if (fs.existsSync(fullPath) || (await headHasPath(repo, gitPath))) {
          return NextResponse.json({ error: 'File already exists', path: filePath }, { status: 409 })
        }

        const dir = path.dirname(fullPath)
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(fullPath, content, { encoding: 'utf8', flag: 'wx' })
        owned = true

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) await commitAndPublish(workspace, changed, `fs: create ${filePath}`)

        const stats = fs.statSync(fullPath)
        return NextResponse.json({
          success: true,
          path: filePath,
          modifiedAt: stats.mtime.toISOString(),
        })
      } catch (error) {
        if (owned) {
          await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
          fs.rmSync(fullPath, { force: true })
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
    console.error('Error in /api/fs/file:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
