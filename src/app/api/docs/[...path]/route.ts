import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { loadConfig } from '@/lib/git/config'
import { enqueueCommit } from '@/lib/git/queue'
import { runGit, type GitRepo } from '@/lib/git/repo'
import { readJsonObject, sha256 } from '@/lib/security'
import { realInside, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

function docPathFrom(params: unknown): string | null {
  if (typeof params !== 'object' || params === null || !('path' in params)) return null
  const segments = params.path
  if (!Array.isArray(segments) || segments.length === 0 || !segments.every((s) => typeof s === 'string')) return null
  return segments.join('/')
}

/**
 * Get a doc and its content hash.
 * GET /api/docs/[...path]
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const docPath = docPathFrom(await params)
    if (!docPath) return NextResponse.json({ error: 'Invalid doc path' }, { status: 400 })

    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo | null = loadConfig().kind === 'gitlab'
      ? { dir: workspaceRoot, env: process.env }
      : null
    const fullPath = realInside(workspaceRoot, docPath)
    const gitPath = path.relative(path.resolve(workspaceRoot), fullPath).split(path.sep).join('/')
    if (repo !== null) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
    if (!fs.existsSync(fullPath)) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const content = fs.readFileSync(fullPath, 'utf-8')
    const stats = fs.statSync(fullPath)
    const firstLine = content.split('\n')[0]
    const title = firstLine.startsWith('# ') ? firstLine.slice(2).trim() : path.basename(docPath, '.md')

    return NextResponse.json({
      path: docPath,
      title,
      content,
      hash: sha256(content),
      modifiedAt: stats.mtime.toISOString(),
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
  let repo: GitRepo | null = null
  let gitPath = ''
  let fullPath: string | undefined
  let tempPath: string | undefined
  let existed = false
  let mutating = false

  try {
    const docPath = docPathFrom(await params)
    if (!docPath) return NextResponse.json({ error: 'Invalid doc path' }, { status: 400 })

    const body = await readJsonObject(request)
    if (!body || typeof body.content !== 'string') {
      return NextResponse.json({ error: 'content is required' }, { status: 400 })
    }

    const workspaceRoot = await workspaceForRequest(request)
    repo = loadConfig().kind === 'gitlab' ? { dir: workspaceRoot, env: process.env } : null
    fullPath = realInside(workspaceRoot, docPath)
    gitPath = path.relative(path.resolve(workspaceRoot), fullPath).split(path.sep).join('/')
    if (repo !== null) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
    existed = fs.existsSync(fullPath)
    const currentContent = existed ? fs.readFileSync(fullPath, 'utf-8') : ''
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

    const parentDir = path.dirname(fullPath)
    if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true })
    tempPath = uuidTempPath(parentDir, path.basename(fullPath))
    mutating = true
    fs.writeFileSync(tempPath, body.content, 'utf-8')
    fs.renameSync(tempPath, fullPath)
    tempPath = undefined

    if (repo !== null) {
      const status = await runGit(repo, ['status', '--porcelain', '-z', '--', gitPath])
      const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
      if (changed.length > 0) await enqueueCommit(repo, changed, `docs: write ${docPath}`)
    }

    return NextResponse.json({
      success: true,
      path: docPath,
      hash: sha256(body.content),
      modifiedAt: new Date().toISOString(),
    })
  } catch (error) {
    if (tempPath !== undefined) fs.rmSync(tempPath, { force: true })
    if (mutating && repo !== null && fullPath !== undefined) {
      await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
      if (existed) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
      else fs.rmSync(fullPath, { force: true })
    }
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/docs/[...path] POST:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
