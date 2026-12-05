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
  ticketCounts: Record<string, number>
  totalTickets: number
}

function project(slug: string): Project {
  return {
    slug,
    name: slug.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' '),
    acronym: slug.slice(0, 3).toUpperCase(),
    color: '#3B82F6',
    ticketCounts: {},
    totalTickets: 0,
  }
}

/** The list of the boards grows with every created project. */
function stubFetch(): ReturnType<typeof vi.fn> {
  const boards: Project[] = []
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { slug: string }
      boards.push(project(body.slug))
      return new Response(JSON.stringify({ success: true, project: project(body.slug) }), {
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

    // the new board is in the list, without a manual reload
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
    // the dialog stays open
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})
