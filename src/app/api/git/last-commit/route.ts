import { NextRequest, NextResponse } from 'next/server'
import 'server-only'

import { runGit, type GitRepo } from '@/lib/git/repo'
import { HttpError, workspaceForRequest } from '@/lib/workspace-request'

const SEPARATOR = '\x1f'

export interface LastCommit {
  sha: string
  author: string
  date: string
  message: string
}

/**
 * The last commit of the connected repository.
 * GET /api/git/last-commit
 */
export async function GET(request: NextRequest) {
  try {
    const workspaceRoot = await workspaceForRequest(request)
    const repo: GitRepo = { dir: workspaceRoot, env: process.env }

    const output = await runGit(repo, [
      'log', '-1', `--format=%H${SEPARATOR}%an${SEPARATOR}%aI${SEPARATOR}%s${SEPARATOR}%b`,
    ]).catch(() => '')

    if (output.trim() === '') return NextResponse.json({ commit: null })

    const [sha = '', author = '', date = '', subject = '', body = ''] = output.split(SEPARATOR)
    const message = body.trim() === '' ? subject : `${subject}\n${body.trim()}`

    const commit: LastCommit = { sha, author, date, message }
    return NextResponse.json({ commit })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Error in /api/git/last-commit:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
