import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import * as repoModule from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-git-only-token-321'

let root: string
let repoDir: string
let savedStateDir: string | undefined

let explorerRoute: typeof import('../app/api/fs/file-explorer/route')
let listRoute: typeof import('../app/api/fs/file-list/route')
let readRoute: typeof import('../app/api/fs/read/route')
let docsListRoute: typeof import('../app/api/docs/list/route')
let docsRoute: typeof import('../app/api/docs/[...path]/route')
let ticketsRoute: typeof import('../app/api/kanban/tickets/route')

async function git(args: string[], cwd: string, env?: Record<string, string>): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    ...(env === undefined ? {} : { env: { ...process.env, ...env } }),
  })
  return stdout
}

/** A node of the tree of the repository. */
interface TreeNode {
  name: string
  path?: string
  modifiedAt?: string
  done?: boolean
  children?: TreeNode[]
}

function apiRequest(url: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: { cookie: 'bb_session=token' },
  })
}

function bodyRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'bb_session=token' },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-git-only-'))
  repoDir = path.join(root, 'repo')
  const remoteDir = path.join(root, 'remote.git')
  const seedDir = path.join(root, 'seed')
  const stateDir = path.join(root, 'state')

  savedStateDir = process.env.BENTOBOARD_STATE_DIR
  process.env.BENTOBOARD_STATE_DIR = stateDir

  await mkdir(seedDir, { recursive: true })
  await git(['init', '--bare', '--initial-branch=main', remoteDir], root)
  await git(['init', '--initial-branch=main'], seedDir)

  const files: Record<string, string> = {
    'note.md': '# Committed\n',
    'done.md': '---\nstatus: done\n---\n\n# Done\n',
    'README.md': '# Readme\n',
    'CHANGELOG.md': '# Changelog\n',
    'CONTRIBUTING.md': '# Contributing\n',
    'bentoboard/projects/demo/backlog/DEMO-001-one.md': '# DEMO-001 One\n',
    'bentoboard/research/topic/paper.md': '# Paper\n',
    'bentoboard/skills/code-brainstorm/SKILL.md':
      '---\nname: code-brainstorm\ndescription: Brainstorm new features.\n---\n\n# Git Project Feature Brainstorming\n',
  }
  for (const [name, content] of Object.entries(files)) {
    const fullPath = path.join(seedDir, name)
    await mkdir(path.dirname(fullPath), { recursive: true })
    await writeFile(fullPath, content)
  }

  await git(['add', '--', '.'], seedDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'],
    seedDir,
    { GIT_AUTHOR_DATE: '2026-01-01T00:00:00+00:00', GIT_COMMITTER_DATE: '2026-01-01T00:00:00+00:00' }
  )
  // a second commit, so the files of the repository have different dates
  await writeFile(path.join(seedDir, 'later.md'), '# Later\n')
  await git(['add', '--', 'later.md'], seedDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'docs: add a file'],
    seedDir,
    { GIT_AUTHOR_DATE: '2026-02-01T00:00:00+00:00', GIT_COMMITTER_DATE: '2026-02-01T00:00:00+00:00' }
  )
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)

  await repoModule.cloneProject({
    dir: repoDir,
    remoteUrl: `file://${remoteDir}`,
    branch: 'main',
    token: TOKEN,
  })

  // Files that exist only in the working copy, without a commit.
  await writeFile(path.join(repoDir, 'scratch.md'), '# Scratch\n')
  // The working copy of a committed file carries the marker of a done file —
  // the commit does not. The marker of the repository is the one that counts.
  await writeFile(path.join(repoDir, 'note.md'), '---\nstatus: done\n---\n\n# Committed\n')
  await mkdir(path.join(repoDir, 'bentoboard/research/topic'), { recursive: true })
  await writeFile(path.join(repoDir, 'bentoboard/research/topic/uncommitted.md'), '# Uncommitted\n')
  await mkdir(path.join(repoDir, 'bentoboard/projects/demo/backlog'), { recursive: true })
  await writeFile(path.join(repoDir, 'bentoboard/projects/demo/backlog/DEMO-002-two.md'), '# DEMO-002 Two\n')

  explorerRoute = await import('../app/api/fs/file-explorer/route')
  listRoute = await import('../app/api/fs/file-list/route')
  readRoute = await import('../app/api/fs/read/route')
  docsListRoute = await import('../app/api/docs/list/route')
  docsRoute = await import('../app/api/docs/[...path]/route')
  ticketsRoute = await import('../app/api/kanban/tickets/route')
})

afterAll(async () => {
  if (savedStateDir === undefined) delete process.env.BENTOBOARD_STATE_DIR
  else process.env.BENTOBOARD_STATE_DIR = savedStateDir
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.clearAllMocks()
  const config: GitHubConfig = {
    appOrigin: 'https://bentoboard.example',
    githubClientId: 'github-client',
    githubClientSecret: 'github-secret',
    stateDir: path.join(root, 'state'),
    pushIntervalMs: 300000,
  }
  vi.mocked(loadConfig).mockReturnValue(config)
  setWorkspaceLookup({
    userForToken: vi.fn(async () => ({ login: 'alice' })),
    getConnection: vi.fn(async () => ({ repoPath: repoDir, githubToken: 'gh-token' })),
  })
})

describe('the repository is the only source of truth', () => {
  it('shows the date of the last change of a file, not the date of the last commit', async () => {
    const response = await explorerRoute.GET(apiRequest('/api/fs/file-explorer?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { entries: Array<{ path: string; modifiedAt: string }> }
    const dates = new Map(data.entries.map((entry) => [entry.path, entry.modifiedAt]))
    // the file of the second commit is newer than the file of the first one
    expect(dates.get('later.md')).toBe('2026-02-01T00:00:00.000Z')
    expect(dates.get('note.md')).toBe('2026-01-01T00:00:00.000Z')
  })

  it('shows the date of the last change of a file in the tree', async () => {
    const response = await listRoute.GET(apiRequest('/api/fs/file-list?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { tree: TreeNode[] }
    const dates = new Map<string, string>()
    const walk = (nodes: TreeNode[]): void => {
      for (const node of nodes) {
        if (node.modifiedAt !== undefined && node.path !== undefined) dates.set(node.path, node.modifiedAt)
        walk(node.children ?? [])
      }
    }
    walk(data.tree)

    expect(dates.get('later.md')).toBe('2026-02-01T00:00:00.000Z')
    expect(dates.get('note.md')).toBe('2026-01-01T00:00:00.000Z')
  })

  it('shows the marker of the committed file', async () => {
    const response = await listRoute.GET(apiRequest('/api/fs/file-list?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { tree: TreeNode[] }
    const markers = new Map<string, boolean>()
    const walk = (nodes: TreeNode[]): void => {
      for (const node of nodes) {
        if (node.path !== undefined) markers.set(node.path, node.done === true)
        walk(node.children ?? [])
      }
    }
    walk(data.tree)

    expect(markers.get('done.md')).toBe(true)
  })

  it('does not show the marker of the working copy', async () => {
    const response = await listRoute.GET(apiRequest('/api/fs/file-list?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { tree: TreeNode[] }
    const markers = new Map<string, boolean>()
    const walk = (nodes: TreeNode[]): void => {
      for (const node of nodes) {
        if (node.path !== undefined) markers.set(node.path, node.done === true)
        walk(node.children ?? [])
      }
    }
    walk(data.tree)

    // The working copy of the file says `status: done`, the commit does not.
    expect(markers.get('note.md')).toBe(false)
  })

  it('does not list a file that is only on disk', async () => {
    const response = await explorerRoute.GET(apiRequest('/api/fs/file-explorer?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { entries: Array<{ path: string }> }
    const paths = data.entries.map((entry) => entry.path)
    expect(paths).toContain('note.md')
    expect(paths).not.toContain('scratch.md')
  })

  it('does not show a file that is only on disk in the tree', async () => {
    const response = await listRoute.GET(apiRequest('/api/fs/file-list?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { tree: TreeNode[] }
    const app = data.tree.find((node) => node.name === 'bentoboard')
    const research = app?.children?.find((node) => node.name === 'research')
    const topic = research?.children?.find((node) => node.name === 'topic')
    expect(topic?.children?.map((node) => node.name)).toEqual(['paper.md'])
  })

  it('refuses to read a file that is only on disk', async () => {
    const response = await readRoute.GET(apiRequest('/api/fs/read?path=scratch.md'))
    expect(response.status).toBe(404)
  })

  it('does not list a document that is only on disk', async () => {
    const response = await docsListRoute.GET(apiRequest('/api/docs/list'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { docs: Array<{ path: string }> }
    const paths = data.docs.map((doc) => doc.path)
    expect(paths).toContain('bentoboard/research/topic/paper.md')
    expect(paths).not.toContain('bentoboard/research/topic/uncommitted.md')
    expect(paths).not.toContain('scratch.md')
  })

  it('does not list a file of the user as a document', async () => {
    const response = await docsListRoute.GET(apiRequest('/api/docs/list'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { docs: Array<{ path: string }> }
    const paths = data.docs.map((doc) => doc.path)
    expect(paths).not.toContain('note.md')
    expect(paths).not.toContain('README.md')
  })

  it('lists the documents of the workspace, and only those', async () => {
    const response = await docsListRoute.GET(apiRequest('/api/docs/list'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { docs: Array<{ path: string }> }
    // the size of the list follows the workspace, not the size of the repository
    expect(data.docs.map((doc) => doc.path).sort()).toEqual([
      'bentoboard/projects/demo/backlog/DEMO-001-one.md',
      'bentoboard/research/topic/paper.md',
      'bentoboard/skills/code-brainstorm/SKILL.md',
    ])
  })

  it('refuses to open a file of the user as a document', async () => {
    const response = await docsRoute.GET(apiRequest('/api/docs/note.md'), {
      params: Promise.resolve({ path: ['note.md'] }),
    })
    expect(response.status).toBe(403)
  })

  it('refuses to write a file of the user as a document', async () => {
    const response = await docsRoute.POST(
      bodyRequest('/api/docs/note.md', { content: '# Changed\n' }),
      { params: Promise.resolve({ path: ['note.md'] }) }
    )
    expect(response.status).toBe(403)
  })

  it('refuses to open a document that is only on disk', async () => {
    const response = await docsRoute.GET(apiRequest('/api/docs/scratch.md'), {
      params: Promise.resolve({ path: ['scratch.md'] }),
    })
    expect(response.status).toBe(403)
  })

  it('refuses to open a document of the workspace that is only on disk', async () => {
    const response = await docsRoute.GET(apiRequest('/api/docs/bentoboard/research/topic/uncommitted.md'), {
      params: Promise.resolve({ path: ['bentoboard', 'research', 'topic', 'uncommitted.md'] }),
    })
    expect(response.status).toBe(404)
  })

  it('takes the title of a document from its frontmatter', async () => {
    const response = await docsRoute.GET(apiRequest('/api/docs/bentoboard/skills/code-brainstorm/SKILL.md'), {
      params: Promise.resolve({ path: ['bentoboard', 'skills', 'code-brainstorm', 'SKILL.md'] }),
    })
    expect(response.status).toBe(200)

    const data = (await response.json()) as { title: string; content: string }
    expect(data.title).toBe('code-brainstorm')
    // the content keeps the frontmatter, the editor shows the file as it is
    expect(data.content.startsWith('---\nname: code-brainstorm')).toBe(true)
  })

  it('takes the title of a document without frontmatter from its heading', async () => {
    const response = await docsRoute.GET(apiRequest('/api/docs/bentoboard/research/topic/paper.md'), {
      params: Promise.resolve({ path: ['bentoboard', 'research', 'topic', 'paper.md'] }),
    })
    expect(response.status).toBe(200)

    const data = (await response.json()) as { title: string }
    expect(data.title).toBe('Paper')
  })

  it('does not list a ticket that is only on disk', async () => {
    const response = await ticketsRoute.GET(apiRequest('/api/kanban/tickets?project=demo'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { tickets: Array<{ id: string }> }
    expect(data.tickets.map((ticket) => ticket.id)).toEqual(['DEMO-001'])
  })

  it('still serves a committed file after it was removed from the working copy', async () => {
    await writeFile(path.join(repoDir, 'note.md'), '# Committed\n')
    await rm(path.join(repoDir, 'note.md'), { force: true })

    const listResponse = await explorerRoute.GET(apiRequest('/api/fs/file-explorer?path='))
    const listData = (await listResponse.json()) as { entries: Array<{ path: string }> }
    expect(listData.entries.map((entry) => entry.path)).toContain('note.md')

    const readResponse = await readRoute.GET(apiRequest('/api/fs/read?path=note.md'))
    expect(readResponse.status).toBe(200)
    const readData = (await readResponse.json()) as { content: string }
    expect(readData.content).toBe('# Committed\n')
  })

  it('serves a document of the workspace after it was removed from the working copy', async () => {
    await writeFile(path.join(repoDir, 'bentoboard/research/topic/paper.md'), '# Local edit\n')
    await rm(path.join(repoDir, 'bentoboard/research/topic/paper.md'), { force: true })

    const docResponse = await docsRoute.GET(apiRequest('/api/docs/bentoboard/research/topic/paper.md'), {
      params: Promise.resolve({ path: ['bentoboard', 'research', 'topic', 'paper.md'] }),
    })
    expect(docResponse.status).toBe(200)
    const docData = (await docResponse.json()) as { content: string }
    expect(docData.content).toBe('# Paper\n')
  })
})
