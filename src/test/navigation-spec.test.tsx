import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  FILE_EXPLORER,
  FILE_LIST,
  FOOTER,
  MENU,
  MOBILE_ENTRIES,
  REPOSITORY_FOLDERS,
} from '../lib/navigation-spec'

const navigation = vi.hoisted(() => ({
  pathname: '/',
  params: { project: 'bentoboard' } as Record<string, string>,
}))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useParams: () => navigation.params,
  useRouter: () => ({ push: vi.fn() }),
}))

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function treeResponse(tree: unknown[], path = ''): Response {
  return jsonResponse({ path, count: tree.length, tree })
}

/** A tree with a folder that holds a folder that holds a file. */
const NESTED_TREE = [
  {
    name: 'git',
    path: 'git',
    type: 'directory',
    children: [
      {
        name: 'deep',
        path: 'git/deep',
        type: 'directory',
        children: [
          { name: 'note.md', path: 'git/deep/note.md', type: 'file', size: 10 },
        ],
      },
    ],
  },
]

/** A tree with a folder that holds a file, and a file at the root. */
const MIXED_TREE = [
  {
    name: 'ideas',
    path: 'ideas',
    type: 'directory',
    children: [
      { name: 'first.md', path: 'ideas/first.md', type: 'file', size: 12 },
    ],
  },
  { name: 'second.md', path: 'second.md', type: 'file', size: 34 },
]

/** True when `before` comes before `after` in the document. */
function precedes(before: Element, after: Element): boolean {
  return (before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

describe('navigation spec', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.pathname = '/'
  })

  describe('the spec itself', () => {
    it('names the menu, the file list, the file explorer and the settings', () => {
      expect(MENU.map((entry) => entry.label)).toEqual(['Inbox', 'Projects', 'Skills', 'Research'])
      expect(FILE_LIST.label).toBe('File List')
      expect(FILE_EXPLORER.label).toBe('File Explorer')
      expect(FOOTER.label).toBe('Settings')
    })

    it('gives every entry a view and a folder', () => {
      for (const entry of [...MENU, FILE_LIST, FILE_EXPLORER, FOOTER]) {
        expect(entry.view).toBeTruthy()
        expect(entry.folder).toBeTypeOf('string')
      }
    })
  })

  describe('the sidebar', () => {
    it('shows exactly the entries of the spec, in order', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
        repoPath: '/tmp/repo',
        branch: 'main',
        ahead: 0,
        lastPushAt: null,
        lastResult: 'ok',
      })))

      const { Sidebar } = await import('../components/layout/Sidebar')
      render(createElement(Sidebar))

      await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())

      const links = screen.getAllByRole('link')
      expect(links.map((link) => link.textContent?.trim())).toEqual([
        'Inbox',
        'Projects',
        'Skills',
        'Research',
        'File List',
        'File Explorer',
        'Settings',
      ])
      expect(links.map((link) => link.getAttribute('href'))).toEqual(
        [...MENU, FILE_LIST, FILE_EXPLORER, FOOTER].map((entry) => entry.href),
      )
    })

    it('keeps the file list and the file explorer in their own bar, below the divider', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
        repoPath: '/tmp/repo',
        branch: 'main',
        ahead: 0,
        lastPushAt: null,
        lastResult: 'ok',
      })))

      const { Sidebar } = await import('../components/layout/Sidebar')
      const { container } = render(createElement(Sidebar))

      await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())

      const divider = container.querySelector('.h-px')
      expect(divider).toBeTruthy()

      const research = screen.getByRole('link', { name: 'Research' })
      const fileList = screen.getByRole('link', { name: 'File List' })
      const explorer = screen.getByRole('link', { name: 'File Explorer' })
      const settings = screen.getByRole('link', { name: 'Settings' })

      expect(precedes(research, divider!)).toBe(true)
      expect(precedes(divider!, fileList)).toBe(true)
      expect(precedes(fileList, explorer)).toBe(true)
      expect(precedes(explorer, settings)).toBe(true)
    })

    it('never lists a folder of the repository root', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
        repoPath: '/tmp/repo',
        branch: 'main',
        ahead: 0,
        lastPushAt: null,
        lastResult: 'ok',
      })))

      const { Sidebar } = await import('../components/layout/Sidebar')
      render(createElement(Sidebar))

      await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())

      const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '')
      const allowed = new Set([...MENU, FILE_LIST, FILE_EXPLORER, FOOTER].map((entry) => entry.href))

      expect(hrefs.filter((href) => !allowed.has(href))).toEqual([])
      expect(hrefs.filter((href) => href.startsWith('/workspace'))).toEqual([])
      expect(hrefs.filter((href) => href.startsWith('/files'))).toEqual([])
      expect(REPOSITORY_FOLDERS.length).toBeGreaterThan(0)
    })

    it('has no boards section', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
        repoPath: '/tmp/repo',
        branch: 'main',
        ahead: 0,
        lastPushAt: null,
        lastResult: 'ok',
      })))

      const { Sidebar } = await import('../components/layout/Sidebar')
      render(createElement(Sidebar))

      await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())

      const names = screen.getAllByRole('link').map((link) => link.textContent?.trim())
      expect(names).not.toContain('Boards')
      expect(names).not.toContain('Dedicated views')
    })
  })

  describe('the mobile tab bar', () => {
    it('opens the same entries as the sidebar', async () => {
      const { MobileNav } = await import('../components/layout/MobileNav')
      render(createElement(MobileNav))

      const links = screen.getAllByRole('link')
      expect(links.map((link) => link.getAttribute('href'))).toEqual(
        MOBILE_ENTRIES.map((entry) => entry.href),
      )
      expect(links.map((link) => link.textContent?.trim())).toEqual(
        MOBILE_ENTRIES.map((entry) => entry.shortLabel ?? entry.label),
      )
    })
  })

  describe('the view of every entry', () => {
    it('shows the inbox as a flat list of files', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => treeResponse(MIXED_TREE, 'inbox')))

      const { default: InboxPage } = await import('../app/(app)/inbox/page')
      render(createElement(InboxPage))

      expect(await screen.findByText('first.md')).toBeTruthy()
      expect(screen.getAllByText('second.md').length).toBeGreaterThan(0)
      // a flat list has no folder rows
      expect(screen.queryByRole('button', { name: /ideas/ })).toBeNull()
    })

    it('navigates the folders of the skills', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => treeResponse(NESTED_TREE, 'skills')))

      const { default: SkillsPage } = await import('../app/(app)/skills/page')
      render(createElement(SkillsPage))

      // the exact name of the folder row, the trash icon of the row has another name
      const folder = await screen.findByRole('button', { name: 'deep' })
      expect(screen.queryByText('note.md')).toBeNull()

      fireEvent.click(folder)

      await waitFor(() => expect(screen.getByText('note.md')).toBeTruthy())
    })

    it('navigates the folders of the research', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => treeResponse(NESTED_TREE, 'research')))

      const { default: ResearchPage } = await import('../app/(app)/research/page')
      render(createElement(ResearchPage))

      // the exact name of the folder row, the trash icon of the row has another name
      const folder = await screen.findByRole('button', { name: 'deep' })
      expect(screen.queryByText('note.md')).toBeNull()

      fireEvent.click(folder)

      await waitFor(() => expect(screen.getByText('note.md')).toBeTruthy())
    })

    it('navigates the folders of the file list', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => treeResponse(NESTED_TREE, '')))

      const { default: FileListPage } = await import('../app/(app)/file-list/page')
      render(createElement(FileListPage))

      // the exact name of the folder row, the trash icon of the row has another name
      const folder = await screen.findByRole('button', { name: 'deep' })
      expect(screen.queryByText('note.md')).toBeNull()

      fireEvent.click(folder)

      await waitFor(() => expect(screen.getByText('note.md')).toBeTruthy())
    })

    it('opens the kanban board of a project from the project overview', async () => {
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.startsWith('/api/kanban/projects')) {
          return jsonResponse({
            projects: [{
              slug: 'bentoboard',
              name: 'BentoBoard',
              acronym: 'BENTO',
              color: '#3B82F6',
              ticketCounts: {},
              totalTickets: 0,
            }],
          })
        }
        if (url.startsWith('/api/kanban/tickets')) return jsonResponse({ tickets: [] })
        return jsonResponse({})
      }))

      const { default: ProjectsPage } = await import('../app/(app)/projects/page')
      render(createElement(ProjectsPage))

      // The name of the project is the link to its board. The edit button of the
      // card carries the name of the project in its own label, so the query goes
      // for the text of the name, not for the name of every link.
      const link = (await screen.findByText('BentoBoard')).closest('a')
      expect(link?.getAttribute('href')).toBe('/projects/bentoboard')

      cleanup()

      navigation.params = { project: 'bentoboard' }
      const { default: ProjectBoardPage } = await import('../app/(app)/projects/[project]/page')
      render(createElement(ProjectBoardPage))

      // the board of the project: one column per phase
      await waitFor(() => expect(screen.getByText('Backlog')).toBeTruthy())
      expect(screen.getByText('In Progress')).toBeTruthy()
    })
  })
})
