import { execFile } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { readBlob, readBlobs, runGit, type GitRepo } from '../lib/git/repo'
import { ticketFiles } from '../lib/git/ticket-source'
import { scanWorkspace } from '../lib/leave-tracker'
import { scriptDir } from './exec-capable'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const execFileAsync = promisify(execFile)
const TICKETS = 12

let root: string
let repoDir: string
let callLog: string
let recorderDir = ''
let savedPath: string | undefined
/** The directory of the recorder of the git calls: the host has to run it. */
const binDir = scriptDir()

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/**
 * A `git` that writes down every call before it runs the real one.
 *
 * The number of git processes is the thing the ticket is about, so it is measured
 * instead of guessed.
 */
async function installGitRecorder(dir: string, log: string): Promise<void> {
  await mkdir(dir, { recursive: true })
  const wrapper = path.join(dir, 'git')
  await writeFile(
    wrapper,
    ['#!/bin/sh', `printf '%s\\n' "$*" >> '${log}'`, 'exec /usr/bin/git "$@"', ''].join('\n'),
    { mode: 0o755 },
  )
  await chmod(wrapper, 0o755)
}

async function calls(): Promise<string[]> {
  const log = await readFile(callLog, 'utf8').catch(() => '')
  return log.split('\n').filter((line) => line !== '')
}

async function catFileCalls(): Promise<string[]> {
  return (await calls()).filter((line) => line.startsWith('cat-file'))
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-batch-blobs-'))
  repoDir = path.join(root, 'repo')
  callLog = path.join(root, 'git-calls.log')
  await writeFile(callLog, '')

  recorderDir = ''
  if (binDir !== '') {
    recorderDir = await mkdtemp(path.join(binDir, 'bentoboard-git-recorder-'))
    await installGitRecorder(recorderDir, callLog)
    savedPath = process.env.PATH
    process.env.PATH = `${recorderDir}:${savedPath ?? ''}`
  }

  await mkdir(path.join(repoDir, 'bentoboard', 'projects', 'demo', 'to-do'), { recursive: true })
  await mkdir(path.join(repoDir, 'notes'), { recursive: true })
  await git(['init', '--initial-branch=main'], repoDir)
  for (let index = 1; index <= TICKETS; index += 1) {
    const id = String(index).padStart(3, '0')
    await writeFile(
      path.join(repoDir, 'bentoboard', 'projects', 'demo', 'to-do', `DEMO-${id}-a-ticket.md`),
      `---\norder: ${index}\n---\n\n# DEMO-${id} A Ticket\n\nThe body of the ticket.\n`,
    )
  }
  await writeFile(path.join(repoDir, 'notes', 'readme.md'), '# Notes\n\nA note.\n')
  await git(['add', '--', '.'], repoDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'],
    repoDir,
  )
})

afterAll(async () => {
  if (savedPath === undefined) delete process.env.PATH
  else process.env.PATH = savedPath
  await rm(root, { recursive: true, force: true })
  await rm(recorderDir, { recursive: true, force: true })
})

describe('readBlobs', () => {
  it('returns the same content as the single reader', async () => {
    const repo: GitRepo = { dir: repoDir, env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' } }
    const entries = await runGit(repo, ['ls-tree', '-r', 'HEAD']).then((output) =>
      output
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => line.split('\t')[0].split(' ')[2]),
    )

    const batched = await readBlobs(repo, entries)

    expect(batched.size).toBe(entries.length)
    for (const oid of entries) {
      const single = await readBlob(repo, oid)
      expect(batched.get(oid)?.toString('utf8')).toBe(single)
    }
  })
})

describe('the readers of the board', () => {
  it.skipIf(binDir === '')('reads the tickets of a project in one git process', async () => {
    await writeFile(callLog, '')

    const files = await ticketFiles(repoDir, 'bentoboard/projects/demo')

    expect(files.length).toBe(TICKETS)
    expect(files[0]?.content).toContain('# DEMO-001 A Ticket')
    expect(files[0]?.modifiedAt).not.toBe('')
    expect(await catFileCalls()).toHaveLength(1)
  })

  it.skipIf(binDir === '')('scans the workspace in one git process', async () => {
    await writeFile(callLog, '')

    const entries = await scanWorkspace(repoDir)

    expect(entries.length).toBe(TICKETS + 1)
    expect(await catFileCalls()).toHaveLength(1)
  })
})
