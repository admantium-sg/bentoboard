import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { MAX_FILE_SIZE } from '@/lib/file-size'
import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headFile, lastCommitTime, readBlob, runGit, workingCopyDiffers, type GitRepo } from '@/lib/git/repo'
import { readJsonObject, sha256 } from '@/lib/security'
import { gitPathFor, realInside, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { frontmatterTitle, splitFrontmatter } from '@/lib/frontmatter'
import { HttpError, workspaceGitForRequest } from '@/lib/workspace-request'

function docPathFrom(params: unknown): string | null {
  if (typeof params !== 'object' || params === null || !('path' in params)) return null
  const segments = params.path
  if (!Array.isArray(segments) || segments.length === 0 || !segments.every((s) => typeof s === 'string')) return null
  return segments.join('/')
}

/**
 * Get a doc and its content hash.
 * GET /api/docs/[...path]
 *
 * The content comes from the repository, not from the working copy on disk.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const docPath = docPathFrom(await params)
    if (!docPath) return NextResponse.json({ error: 'Invalid doc path' }, { status: 400 })

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, docPath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    const file = await headFile(repo, gitPath)
    if (file === null) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 })
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large', path: docPath, maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const content = await readBlob(repo, file.oid)
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large', path: docPath, maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const firstLine = content.split('\n')[0]
    const heading = firstLine.startsWith('# ') ? firstLine.slice(2).trim() : null
    // The frontmatter carries the name of the file; the heading and the file name are the fallbacks.
    const { fields } = splitFrontmatter(content)
    const title = frontmatterTitle(fields, heading ?? path.basename(docPath, '.md'))

    return NextResponse.json({
      path: docPath,
      title,
      content,
      hash: sha256(content),
      modifiedAt: await lastCommitTime(repo),
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/docs/[...path] GET:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * Write doc content after an expected-hash conflict check.
 * POST /api/docs/[...path]
 * Body: { content, expectedHash? }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const docPath = docPathFrom(await params)
    if (!docPath) return NextResponse.json({ error: 'Invalid doc path' }, { status: 400 })

    const body = await readJsonObject(request)
    if (!body || typeof body.content !== 'string') {
      return NextResponse.json({ error: 'content is required' }, { status: 400 })
    }
    const content = body.content
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'Content too large', maxSize: MAX_FILE_SIZE }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const fullPath = realInside(workspaceRoot, docPath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    return await runSerialized(workspaceRoot, async () => {
      let tempPath: string | undefined
      let existed = false
      let mutating = false
      try {
        const current = await headFile(repo, gitPath)
        existed = current !== null
        const currentContent = current === null ? '' : await readBlob(repo, current.oid)
        const currentHash = sha256(currentContent)
        const expected = body.expectedHash

        if (typeof expected === 'string') {
          if (currentHash !== expected) {
            return NextResponse.json({
              error: 'Conflict detected',
              message: 'File has been modified since you started editing',
              currentHash,
            }, { status: 409 })
          }
        } else if (expected !== undefined || existed) {
          return NextResponse.json({ error: 'content and expectedHash are required' }, { status: 400 })
        }

        // A change in the working copy that is not committed yet must not be lost.
        if (current !== null && workingCopyDiffers(fullPath, currentContent)) {
          return NextResponse.json({
            error: 'Conflict detected',
            message: 'The file has uncommitted changes',
            currentHash,
          }, { status: 409 })
        }

        const parentDir = path.dirname(fullPath)
        if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true })
        tempPath = uuidTempPath(parentDir, path.basename(fullPath))
        mutating = true
        fs.writeFileSync(tempPath, content, 'utf-8')
        fs.renameSync(tempPath, fullPath)
        tempPath = undefined

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) await commitAndPublish(workspace, changed, `docs: write ${docPath}`)

        return NextResponse.json({
          success: true,
          path: docPath,
          hash: sha256(content),
          modifiedAt: new Date().toISOString(),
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
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/docs/[...path] POST:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
