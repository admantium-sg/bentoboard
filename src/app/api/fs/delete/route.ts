import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headHasPath, runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject } from '@/lib/security'
import { gitPathFor, realInside, resolveInside, unsafePathStatus } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

/**
 * Delete a file or a directory — the File List, the File Explorer and the
 * document editor use it.
 * DELETE /api/fs/delete
 * Body: { path }
 */
export async function DELETE(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { path: filePath } = body
    if (typeof filePath !== 'string' || !filePath) {
      return NextResponse.json({ error: 'path required' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo

    const lexicalPath = resolveInside(workspaceRoot, filePath)
    if (lexicalPath === path.resolve(workspaceRoot)) {
      return NextResponse.json({ error: 'Cannot delete root workspace directory' }, { status: 400 })
    }

    const realPath = realInside(workspaceRoot, filePath)
    let isSymlink = false
    try {
      isSymlink = fs.lstatSync(lexicalPath).isSymbolicLink()
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
    }
    const fullPath = isSymlink ? lexicalPath : realPath
    if (!isSymlink && realPath === fs.realpathSync(workspaceRoot)) {
      return NextResponse.json({ error: 'Cannot delete root workspace directory' }, { status: 400 })
    }
    const gitPath = isSymlink
      ? path.relative(path.resolve(workspaceRoot), lexicalPath).split(path.sep).join('/')
      : gitPathFor(workspaceRoot, fullPath)

    return await runSerialized(workspaceRoot, async () => {
      let mutating = false
      try {
        await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
        if (!fs.existsSync(fullPath) && !(await headHasPath(repo, gitPath))) {
          return NextResponse.json({ error: 'Path not found', path: filePath }, { status: 404 })
        }

        const stats = fs.lstatSync(fullPath)
        mutating = true
        if (stats.isDirectory() && !stats.isSymbolicLink()) {
          fs.rmSync(fullPath, { recursive: true, force: true })
        } else {
          fs.unlinkSync(fullPath)
        }

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) await commitAndPublish(workspace, changed, `fs: delete ${filePath}`)

        return NextResponse.json({
          success: true,
          path: filePath,
          type: stats.isDirectory() ? 'directory' : 'file',
        })
      } catch (error) {
        if (mutating) {
          await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
          await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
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
    console.error('Error in /api/fs/delete:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
