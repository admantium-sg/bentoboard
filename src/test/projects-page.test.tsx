import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBentoStore } from '../lib/store'

const navigation = vi.hoisted(() => ({ pathname: '/projects' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}))

interface Project {
  slug: string
  name: string
  acronym: string
  color: string
  type: string | null
  repo: string | null
  ticketCounts: Record<string, number>
  totalTickets: number
}

function project(slug: string, extra: Partial<Project> = {}): Project {
  return {
    slug,
    name: slug.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' '),
    acronym: slug.slice(0, 3).toUpperCase(),
    color: '#3B82F6',
    type: null,
    repo: null,
    ticketCounts: {},
    totalTickets: 0,
    ...extra,
  }
}

function stubFetch(boards: Project[] = []): ReturnType<typeof vi.fn> {
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes('/api/kanban/horizons')) {
      return new Response(JSON.stringify({ horizons: [{ name: 'week', tickets: [] }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { slug: string; type?: string; repo?: string }
      const created = project(body.slug, { type: body.type ?? null, repo: body.repo ?? null })
      boards.push(created)
      return new Response(JSON.stringify({ success: true, project: created }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ projects: boards }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', request)
  return request
}

describe('the projects page', () => {
  beforeEach(() => {
    useBentoStore.setState({ projects: [] })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows a New Project button when there are boards', async () => {
    stubFetch()

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('New Project')).toBeTruthy()
  })

  it('shows a New Project button when there is no board', async () => {
    stubFetch()

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('No projects found')).toBeTruthy()
    expect(screen.getByText('New Project')).toBeTruthy()
  })

  it('opens the dialog and creates the board', async () => {
    const request = stubFetch()

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    fireEvent.click(await screen.findByText('New Project'))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('New Project')).toBeTruthy()

    fireEvent.change(within(dialog).getByPlaceholderText('e.g. bentoboard'), { target: { value: 'My Board' } })
    fireEvent.click(within(dialog).getByText('Create Project'))

    await waitFor(() => {
      const post = request.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === 'POST')
      expect(post).toBeTruthy()
      expect(JSON.parse(String((post![1] as RequestInit).body)).slug).toBe('my-board')
    })

    expect(await screen.findByText('my-board')).toBeTruthy()
  })

  it('shows the error of a refused name', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ error: 'The project already exists' }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ projects: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }))

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    fireEvent.click(await screen.findByText('New Project'))
    fireEvent.change(screen.getByPlaceholderText('e.g. bentoboard'), { target: { value: 'twice' } })
    fireEvent.click(screen.getByText('Create Project'))

    expect(await screen.findByText('The project already exists')).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})

describe('the type of a project', () => {
  beforeEach(() => {
    useBentoStore.setState({ projects: [] })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows the type as a chip on the card', async () => {
    stubFetch([project('bentoboard', { type: 'dev' })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('dev')).toBeTruthy()
  })

  it('trims a type to three characters', async () => {
    stubFetch([project('bentoboard', { type: 'organization' })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('org')).toBeTruthy()
    expect(screen.queryByText('organization')).toBe(null)
  })

  it('shows no chip without a type', async () => {
    stubFetch([project('plain')])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('plain')).toBeTruthy()
    expect(screen.queryByText('dev')).toBe(null)
  })

  it('shows the repository of a dev project', async () => {
    stubFetch([project('bentoboard', { type: 'dev', repo: 'github.com/admantium-sg/bentoboard' })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const repo = await screen.findByText('github.com/admantium-sg/bentoboard')
    expect(repo.getAttribute('title')).toBe('github.com/admantium-sg/bentoboard')
  })

  it('has an Edit project button that opens the project file', async () => {
    stubFetch([project('bentoboard', { type: 'dev' })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const edit = await screen.findByLabelText('Edit the metadata of Bentoboard')
    expect(edit.getAttribute('href')).toBe('/docs/bentoboard/projects/bentoboard/project.md')
  })
})

describe('the card of a project', () => {
  beforeEach(() => {
    useBentoStore.setState({ projects: [] })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('holds the edit button in the header, not in the footer', async () => {
    stubFetch([project('bentoboard', { type: 'dev', ticketCounts: { backlog: 16, done: 40 } })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const edit = await screen.findByLabelText('Edit the metadata of Bentoboard')
    const pill = await screen.findByText('16 backlog')
    const pillRow = pill.parentElement as HTMLElement

    const header = edit.parentElement?.parentElement as HTMLElement
    expect(within(header).getByText('Bentoboard')).toBeTruthy()
    expect(pillRow.contains(edit)).toBe(false)
    expect(header.contains(pill)).toBe(false)
    expect(edit.compareDocumentPosition(pillRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('truncates a long slug next to the edit button', async () => {
    stubFetch([project('bentoboard', { type: 'dev' })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const slug = await screen.findByText('bentoboard')
    expect(slug.className).toContain('truncate')
    expect(slug.getAttribute('title')).toBe('bentoboard')
  })

  it('keeps the text of a phase pill on one line', async () => {
    stubFetch([project('bentoboard', { type: 'dev', ticketCounts: { backlog: 16, done: 40 } })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const pill = await screen.findByText('16 backlog')
    expect(pill.className).toContain('whitespace-nowrap')
    expect(pill.className).toContain('flex-grow')
  })

  it('shows the count of the pull-request phase', async () => {
    stubFetch([project('bentoboard', { type: 'dev', ticketCounts: { backlog: 16, 'pull-request': 3, done: 40 } })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('3 pull request')).toBeTruthy()
  })

  it('shows the open phases in the summary line and the rest in the pills', async () => {
    stubFetch([project('bentoboard', {
      type: 'dev',
      ticketCounts: {
        backlog: 16,
        'to-do': 1,
        'in-progress': 1,
        'in-review': 2,
        'pull-request': 3,
        blocked: 4,
        cancelled: 23,
        done: 40,
      },
    })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('1 in progress')).toBeTruthy()
    expect(screen.getByText('2 in review')).toBeTruthy()
    expect(screen.getByText('3 pull request')).toBeTruthy()
    expect(screen.getByText('4 blocked')).toBeTruthy()

    const pill = screen.getByText('16 backlog')
    const pillRow = pill.parentElement as HTMLElement
    expect(within(pillRow).getByText('1 to-do')).toBeTruthy()
    expect(within(pillRow).getByText('23 cancelled')).toBeTruthy()
    expect(within(pillRow).getByText('40 done')).toBeTruthy()
    expect(within(pillRow).queryByText(/in-progress/)).toBe(null)
    expect(within(pillRow).queryByText(/in-review/)).toBe(null)
    expect(within(pillRow).queryByText(/pull-request/)).toBe(null)
    expect(within(pillRow).queryByText(/blocked/)).toBe(null)
  })

  it('shows the phases of the pills in the order of the split', async () => {
    stubFetch([project('bentoboard', { type: 'dev', ticketCounts: { backlog: 16, 'to-do': 1, cancelled: 23, done: 40 } })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const pill = await screen.findByText('16 backlog')
    const pillRow = pill.parentElement as HTMLElement
    const phases = Array.from(pillRow.children).map((child) => child.textContent)
    expect(phases).toEqual(['16 backlog', '1 to-do', '23 cancelled', '40 done'])
  })

  it('colors the counts of the summary line with the theme variables', async () => {
    stubFetch([project('bentoboard', {
      type: 'dev',
      ticketCounts: { 'in-progress': 1, 'in-review': 2, 'pull-request': 3, blocked: 4 },
    })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect((await screen.findByText('1 in progress')).style.color).toBe('var(--text-muted)')
    expect(screen.getByText('2 in review').style.color).toBe('var(--info)')
    expect(screen.getByText('3 pull request').style.color).toBe('var(--warning)')
    expect(screen.getByText('4 blocked').style.color).toBe('var(--danger)')
  })

  it('wraps the summary row and keeps the count whole', async () => {
    stubFetch([project('bentoboard', { type: 'dev', ticketCounts: { backlog: 16, 'pull-request': 3, done: 40 }, totalTickets: 59 })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const count = await screen.findByText('3 pull request')
    const line = count.closest('a') as HTMLElement
    expect(line.className).toContain('flex-wrap')
    expect(line.className).not.toContain('flex-nowrap')
    expect(line.className).toContain('overflow-hidden')

    expect(count.className).toContain('whitespace-nowrap')
    expect(count.className).not.toContain('truncate')

    const wrapper = count.parentElement as HTMLElement
    expect(wrapper.className).not.toContain('min-w-0')

    const total = within(line).getByText('59 tickets')
    expect(total.className).toContain('whitespace-nowrap')
  })

  it('shows a phase without tickets with a zero count in the summary line', async () => {
    stubFetch([project('bentoboard', { type: 'dev', ticketCounts: { backlog: 16, 'pull-request': 3, done: 40 } })])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByText('3 pull request')).toBeTruthy()

    const pill = screen.getByText('16 backlog')
    const pillRow = pill.parentElement as HTMLElement
    const card = pillRow.closest('.glass-card') as HTMLElement
    expect(within(card).getByText('0 in progress')).toBeTruthy()
    expect(within(card).getByText('0 in review')).toBeTruthy()
    expect(within(card).getByText('0 blocked')).toBeTruthy()
    expect((within(card).getByText('0 in progress') as HTMLElement).style.color).toBe('var(--text-muted)')
    expect((within(card).getByText('0 in review') as HTMLElement).style.color).toBe('var(--text-muted)')
    expect((within(card).getByText('0 blocked') as HTMLElement).style.color).toBe('var(--text-muted)')
    expect((within(card).getByText('3 pull request') as HTMLElement).style.color).toBe('var(--warning)')

    expect(within(pillRow).getByText('0 to-do')).toBeTruthy()
    expect(within(pillRow).getByText('0 cancelled')).toBeTruthy()
  })

  it('shows the cards in the order of the list', async () => {
    stubFetch([project('charlie'), project('alpha'), project('bravo')])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    await screen.findByText('charlie')
    const cards = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(cards).toEqual(['Charlie', 'Alpha', 'Bravo'])
  })

  it('shows the list of the horizons below the cards of the projects', async () => {
    stubFetch([project('alpha')])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    const heading = await screen.findByRole('heading', { name: 'Horizons', level: 2 })
    const card = await screen.findByRole('heading', { level: 3 })

    expect(card.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('has a drag handle on every card', async () => {
    stubFetch([project('alpha'), project('bravo')])

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    expect(await screen.findByLabelText('Move Alpha')).toBeTruthy()
    expect(screen.getByLabelText('Move Bravo')).toBeTruthy()
  })
})

describe('the New Project dialog', () => {
  beforeEach(() => {
    useBentoStore.setState({ projects: [] })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('asks for the type and the repository', async () => {
    const request = stubFetch()

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    fireEvent.click(await screen.findByText('New Project'))

    const dialog = screen.getByRole('dialog')
    const type = within(dialog).getByLabelText('Type') as HTMLSelectElement
    expect(type.value).toBe('dev')
    expect(within(dialog).getByPlaceholderText('github.com/owner/name')).toBeTruthy()

    fireEvent.change(within(dialog).getByPlaceholderText('e.g. bentoboard'), { target: { value: 'My Board' } })
    fireEvent.change(within(dialog).getByPlaceholderText('github.com/owner/name'), { target: { value: 'github.com/admantium-sg/my-board' } })
    fireEvent.click(within(dialog).getByText('Create Project'))

    await waitFor(() => {
      const post = request.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === 'POST')
      expect(post).toBeTruthy()
      const body = JSON.parse(String((post![1] as RequestInit).body))
      expect(body.slug).toBe('my-board')
      expect(body.type).toBe('dev')
      expect(body.repo).toBe('github.com/admantium-sg/my-board')
    })
  })

  it('hides the repository for a project that is not a dev project', async () => {
    stubFetch()

    const { default: ProjectsPage } = await import('../app/(app)/projects/page')
    render(createElement(ProjectsPage))

    fireEvent.click(await screen.findByText('New Project'))

    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Type'), { target: { value: 'org' } })

    expect(within(dialog).queryByPlaceholderText('github.com/owner/name')).toBe(null)
  })
})
