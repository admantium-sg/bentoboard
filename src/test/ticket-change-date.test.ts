import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { lastCommitDates, baseGitEnv, type GitRepo } from '../lib/git/repo'
import { laneTickets, ticketFiles } from '../lib/git/ticket-source'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TICKET = '# DEMO-001 One\n\n## Tasks\n- [ ] Work\n'
const BOARD_DIR = 'bentoboard/projects/demo'

let root: string

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

/** A commit with a date of its own, so the history carries two days. */
async function commit(cwd: string, message: string, date: string): Promise<void> {
  await execFileAsync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', message], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  })
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-ticket-change-date-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the date of a ticket', () => {
  it('is the date of the last change of its file', async () => {
    const seed = path.join(root, 'seed')
    const ticketDir = path.join(seed, BOARD_DIR, 'backlog')
    await mkdir(ticketDir, { recursive: true })
    await git(['init', '--initial-branch=main'], seed)

    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), TICKET, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: create the ticket', '2026-01-01T00:00:00+00:00')

    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), `${TICKET}\nchanged\n`, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: change the ticket', '2026-06-06T00:00:00+00:00')

    const files = await ticketFiles(seed, BOARD_DIR)

    // The date of the creation is not the date of the last change.
    expect(files.map((file) => file.modifiedAt)).toEqual(['2026-06-06T00:00:00.000Z'])
  })

  it('is the date the lane card shows for the same file', async () => {
    const seed = path.join(root, 'seed')
    const ticketDir = path.join(seed, BOARD_DIR, 'backlog')
    await mkdir(ticketDir, { recursive: true })
    await git(['init', '--initial-branch=main'], seed)

    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), TICKET, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: create the ticket', '2026-01-01T00:00:00+00:00')

    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), `${TICKET}\nchanged\n`, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: change the ticket', '2026-06-06T00:00:00+00:00')

    // An unrelated commit that is newer than the change of the ticket.
    await writeFile(path.join(seed, 'note.md'), 'a note\n', 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'docs: add a note', '2026-07-07T00:00:00+00:00')

    const repo: GitRepo = { dir: seed, env: baseGitEnv() }
    const lane = await laneTickets(repo, 'demo', 'backlog')

    expect(lane.map((ticket) => ticket.modifiedAt)).toEqual(['2026-06-06T00:00:00.000Z'])
  })

  it('gives every card of a lane its own date', async () => {
    const seed = path.join(root, 'seed')
    const ticketDir = path.join(seed, BOARD_DIR, 'backlog')
    await mkdir(ticketDir, { recursive: true })
    await git(['init', '--initial-branch=main'], seed)

    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), TICKET, 'utf8')
    await writeFile(path.join(ticketDir, 'DEMO-002-two.md'), TICKET, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: create the tickets', '2026-01-01T00:00:00+00:00')

    // The first card is changed on one day, the second one on another day.
    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), `${TICKET}\nchanged\n`, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: change the first ticket', '2026-06-06T00:00:00+00:00')

    await writeFile(path.join(ticketDir, 'DEMO-002-two.md'), `${TICKET}\nchanged\n`, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: change the second ticket', '2026-07-07T00:00:00+00:00')

    const repo: GitRepo = { dir: seed, env: baseGitEnv() }
    const lane = await laneTickets(repo, 'demo', 'backlog')

    // Every card carries the date of its own file, not the date of the lane.
    const dates = Object.fromEntries(lane.map((ticket) => [ticket.id, ticket.modifiedAt]))
    expect(dates).toEqual({
      'DEMO-001': '2026-06-06T00:00:00.000Z',
      'DEMO-002': '2026-07-07T00:00:00.000Z',
    })
  })

  it('is the date the file list shows for the same file', async () => {
    const seed = path.join(root, 'seed')
    const ticketDir = path.join(seed, BOARD_DIR, 'backlog')
    await mkdir(ticketDir, { recursive: true })
    await git(['init', '--initial-branch=main'], seed)

    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), TICKET, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: create the ticket', '2026-01-01T00:00:00+00:00')

    await writeFile(path.join(ticketDir, 'DEMO-001-one.md'), `${TICKET}\nchanged\n`, 'utf8')
    await git(['add', '--', '.'], seed)
    await commit(seed, 'chore: change the ticket', '2026-06-06T00:00:00+00:00')

    const repo: GitRepo = { dir: seed, env: baseGitEnv() }
    const dates = await lastCommitDates(repo, BOARD_DIR)
    const files = await ticketFiles(seed, BOARD_DIR)

    expect(files.map((file) => file.modifiedAt)).toEqual([...dates.values()])
  })
})
