import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { MAX_FILE_SIZE } from '@/lib/file-size'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headFile, readBlob, runGit, workingCopyDiffers, type GitRepo } from '@/lib/git/repo'
import { readJsonObject, sha256 } from '@/lib/security'
import { gitPathFor, realInside, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

/**
 * Write the content of a file atomically after an expected-hash conflict check.
 * POST /api/fs/write
 * Body: { path, content, expectedHash }
 *
 * The low-level write behind the file operations; the document editor writes
 * its documents through the documents API.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { path: relativePath, content, expectedHash, hash } = body
    if (typeof relativePath !== 'string' || typeof content !== 'string') {
      return NextResponse.json({ error: 'Path and content required' }, { status: 400 })
    }

    const expected = typeof expectedHash === 'string' ? expectedHash : hash
    if (typeof expected !== 'string') {
      return NextResponse.json({ error: 'expectedHash required' }, { status: 400 })
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'Content too large', maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, relativePath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    return await runSerialized(workspaceRoot, async () => {
      let tempPath: string | undefined
      let existed = false
      let mutating = false
      try {
        const current = await headFile(repo, gitPath)
        const currentContent = current === null ? '' : await readBlob(repo, current.oid)
        const currentHash = sha256(currentContent)
        if (currentHash !== expected) {
          return NextResponse.json({
            error: 'Conflict detected',
            message: 'File has been modified since you started editing',
            currentHash,
          }, { status: 409 })
        }

        existed = current !== null

        // A change in the working copy that is not committed yet must not be lost.
        if (current !== null && workingCopyDiffers(fullPath, currentContent)) {
          return NextResponse.json({
            error: 'Conflict detected',
            message: 'The file has uncommitted changes',
            currentHash,
          }, { status: 409 })
        }

        const parentDir = path.dirname(fullPath)
        tempPath = uuidTempPath(parentDir, relativePath)
        mutating = true
        fs.writeFileSync(tempPath, content, 'utf-8')
        const stats = fs.statSync(tempPath)
        fs.renameSync(tempPath, fullPath)
        tempPath = undefined

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) await commitAndPublish(workspace, changed, `fs: write ${relativePath}`)

        return NextResponse.json({
          success: true,
          path: relativePath,
          hash: sha256(content),
          modifiedAt: stats.mtime.toISOString(),
          size: stats.size,
        })
      } catch (error) {
        if (tempPath !== undefined) fs.rmSync(tempPath, { force: true })
        if (mutating) {
          await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
          if (existed) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
          else fs.rmSync(fullPath, { force: true })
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
    console.error('Error in /api/fs/write:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
