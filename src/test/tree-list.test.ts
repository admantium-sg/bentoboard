import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../lib/git/config', () => ({ loadConfig: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/inbox',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}))
vi.mock('../lib/git/repo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/git/repo')>()
  return { ...actual, readBlob: vi.fn(actual.readBlob) }
})

import { loadConfig, type GitHubConfig } from '../lib/git/config'
import * as repoModule from '../lib/git/repo'
import { setWorkspaceLookup } from '../lib/workspace-request'

// Git operations are slow on a loaded machine; give them room.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const execFileAsync = promisify(execFile)
const TOKEN = 'glpat-task7-secret-token-321'
const LONG_NOTE = `# OpenAI Note\n\n${'x'.repeat(2048)}\n`

interface Doc {
  path: string
  title: string
  content?: string
  category: string
  project: string
  modifiedAt: string
}

interface LsEntry {
  name: string
  path: string
  type: 'file' | 'directory'
}

interface TreeNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: TreeNode[]
}

let root: string
let repoDir: string
let savedStateDir: string | undefined
let docsRoute: typeof import('../app/api/docs/list/route')
let explorerRoute: typeof import('../app/api/fs/file-explorer/route')
let listRoute: typeof import('../app/api/fs/file-list/route')
let projectsRoute: typeof import('../app/api/kanban/projects/route')

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, encoding: 'utf8' })
  return stdout
}

function apiRequest(url: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: { cookie: 'bb_session=token' },
  })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bentoboard-tree-list-'))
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
    'bentoboard/research/openai/note.md': LONG_NOTE,
    'bentoboard/inbox/note.md': '# Inbox Note',
    'bentoboard/projects/.gitkeep': '',
    'bentoboard/projects/demo/backlog/DEMO-001-one.md': '# DEMO-001 One',
  }
  for (const [name, content] of Object.entries(files)) {
    const fullPath = path.join(seedDir, name)
    await mkdir(path.dirname(fullPath), { recursive: true })
    await writeFile(fullPath, content)
  }

  await git(['add', '--', '.'], seedDir)
  await git(
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example', 'commit', '-m', 'chore: seed'],
    seedDir
  )
  await git(['remote', 'add', 'origin', `file://${remoteDir}`], seedDir)
  await git(['push', 'origin', 'main'], seedDir)

  await repoModule.cloneProject({
    dir: repoDir,
    remoteUrl: `file://${remoteDir}`,
    branch: 'main',
    token: TOKEN,
  })

  docsRoute = await import('../app/api/docs/list/route')
  projectsRoute = await import('../app/api/kanban/projects/route')
  explorerRoute = await import('../app/api/fs/file-explorer/route')
  listRoute = await import('../app/api/fs/file-list/route')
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

describe('object-store listings', () => {
  it('lists document metadata without reading blobs or checking out files', async () => {
    vi.mocked(repoModule.readBlob).mockClear()

    const response = await docsRoute.GET(apiRequest('/api/docs/list'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { docs: Doc[] }
    expect(data.docs.filter((doc) => doc.category === 'research')).toHaveLength(1)
    expect(data.docs.filter((doc) => doc.category === 'inbox')).toHaveLength(1)

    const research = data.docs.find((doc) => doc.path === 'bentoboard/research/openai/note.md')
    expect(research?.category).toBe('research')
    expect(research?.title).toBe('note')
    expect(research?.content).toBeUndefined()
    expect(repoModule.readBlob).not.toHaveBeenCalled()
    expect(await readdir(repoDir)).toEqual(['.git'])
  })

  it('filters documents by their top-level category', async () => {
    const cases: Array<[string, string]> = [
      ['research', 'bentoboard/research/openai/note.md'],
      ['inbox', 'bentoboard/inbox/note.md'],
      ['projects', 'bentoboard/projects/demo/backlog/DEMO-001-one.md'],
    ]

    for (const [category, expectedPath] of cases) {
      const response = await docsRoute.GET(apiRequest(`/api/docs/list?category=${category}`))
      expect(response.status).toBe(200)
      const data = (await response.json()) as { docs: Doc[] }
      expect(data.docs.map((doc) => doc.path)).toEqual([expectedPath])
      expect(data.docs[0]?.category).toBe(category)
    }

    expect(await readdir(repoDir)).toEqual(['.git'])
  })

  it('does not list a keep file as a project', async () => {
    const response = await projectsRoute.GET(apiRequest('/api/kanban/projects'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { projects: Array<{ slug: string }> }
    expect(data.projects.map((project) => project.slug)).toEqual(['demo'])
  })

  it('lists the four workspace directories without reading blob contents', async () => {
    vi.mocked(repoModule.readBlob).mockClear()

    const response = await explorerRoute.GET(apiRequest('/api/fs/file-explorer?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { entries: LsEntry[] }
    expect(data.entries.map((entry) => entry.path)).toEqual(['bentoboard'])
    expect(data.entries.every((entry) => entry.type === 'directory')).toBe(true)
    expect(repoModule.readBlob).not.toHaveBeenCalled()
    expect(await readdir(repoDir)).toEqual(['.git'])
  })

  it('returns the whole repository tree, rooted at the repository root', async () => {
    vi.mocked(repoModule.readBlob).mockClear()

    const response = await listRoute.GET(apiRequest('/api/fs/file-list?path='))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { path: string; tree: TreeNode[] }
    expect(data.path).toBe('')

    const names = data.tree.map((node) => node.name)
    expect(names).toEqual(['bentoboard'])

    const app = data.tree.find((node) => node.name === 'bentoboard')
    const projects = app?.children?.find((node) => node.name === 'projects')
    expect(projects?.children?.map((node) => node.name)).toEqual(['demo'])

    const demo = projects?.children?.[0]
    expect(demo?.children?.map((node) => node.name)).toEqual(['backlog'])

    const backlog = demo?.children?.[0]
    expect(backlog?.children?.map((node) => node.name)).toEqual(['DEMO-001-one.md'])

    expect(repoModule.readBlob).not.toHaveBeenCalled()
    expect(await readdir(repoDir)).toEqual(['.git'])
  })

  it('returns the tree of one folder of the repository', async () => {
    const response = await listRoute.GET(apiRequest('/api/fs/file-list?path=bentoboard/projects'))
    expect(response.status).toBe(200)

    const data = (await response.json()) as { path: string; tree: Array<{ name: string }> }
    expect(data.path).toBe('bentoboard/projects')
    expect(data.tree.map((node) => node.name)).toEqual(['demo'])
  })
})

describe('sidebar links', () => {
  it('links the folders of the repository to their views, and omits the dead pages', async () => {
    const { render, screen, waitFor } = await import('@testing-library/react')
    const { createElement } = await import('react')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      entries: [
        { path: 'bentoboard', type: 'directory' },
      ],
    }), { status: 200, headers: { 'content-type': 'application/json' } })))
    const { Sidebar } = await import('../components/layout/Sidebar')

    render(createElement(Sidebar))
    await waitFor(() => expect(screen.getByRole('link', { name: 'Projects' })).toBeTruthy())
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))

    expect(hrefs).toEqual(expect.arrayContaining([
      '/projects',
      '/research',
      '/inbox',
      '/file-list',
    ]))
    expect(hrefs).not.toContain('/ideas')
    expect(hrefs).not.toContain('/tasks')
    expect(hrefs).toContain('/file-list')
    vi.unstubAllGlobals()
  }, 20000)
})
