import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({ pathname: '/' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}))

function lsResponse(entries: Array<{ path: string; type: string }>): Response {
  return new Response(JSON.stringify({ entries }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

describe('desktop sidebar', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.pathname = '/'
  })

  it('renders one link per folder in the repository', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => lsResponse([
      { path: 'drafts', type: 'directory' },
      { path: 'inbox', type: 'directory' },
      { path: 'kanban', type: 'directory' },
      { path: 'research', type: 'directory' },
      { path: 'README.md', type: 'file' },
    ])))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Kanban' })).toBeTruthy())
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))

    expect(hrefs).toContain('/projects')
    expect(hrefs).not.toContain('/workspace/kanban')
    expect(hrefs).toContain('/inbox')
    expect(hrefs).toContain('/drafts')
    expect(hrefs).toContain('/research')
    expect(hrefs).not.toContain('/workspace/inbox')
    expect(hrefs).not.toContain('/workspace/drafts')
    expect(hrefs).not.toContain('/workspace/research')
    expect(hrefs).not.toContain('/workspace/README.md')
  })

  it('lists every folder exactly once', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => lsResponse([
      { path: 'inbox', type: 'directory' },
      { path: 'kanban', type: 'directory' },
    ])))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())
    const names = screen.getAllByRole('link').map((link) => link.textContent?.trim())

    expect(names.filter((name) => name === 'Inbox')).toHaveLength(1)
  })

  it('names the current workspace without offering a workspace picker', async () => {
    navigation.pathname = '/workspace/research'
    vi.stubGlobal('fetch', vi.fn(async () => lsResponse([
      { path: 'research', type: 'directory' },
    ])))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByText('Workspace')).toBeTruthy())
    expect(screen.getByText('Workspace').parentElement?.textContent).toContain('Research')
    expect(screen.queryByRole('button', { name: /workspace/i })).toBeNull()
  })
})
