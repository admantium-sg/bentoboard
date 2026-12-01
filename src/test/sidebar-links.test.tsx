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
      { path: 'inbox', type: 'directory' },
      { path: 'projects', type: 'directory' },
      { path: 'research', type: 'directory' },
      { path: 'skills', type: 'directory' },
      { path: 'README.md', type: 'file' },
    ])))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Projects' })).toBeTruthy())
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))

    expect(hrefs).toContain('/projects')
    expect(hrefs).not.toContain('/workspace/projects')
    expect(hrefs).toContain('/inbox')
    expect(hrefs).toContain('/research')
    expect(hrefs.filter((href) => href === '/skills')).toHaveLength(1)
    expect(hrefs).not.toContain('/workspace/inbox')
    expect(hrefs).not.toContain('/workspace/research')
    expect(hrefs).not.toContain('/workspace/README.md')
    expect(hrefs.filter((href) => href === '/files')).toHaveLength(1)
  })

  it('lists every folder exactly once', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => lsResponse([
      { path: 'inbox', type: 'directory' },
      { path: 'projects', type: 'directory' },
    ])))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())
    const names = screen.getAllByRole('link').map((link) => link.textContent?.trim())
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))

    expect(names.filter((name) => name === 'Inbox')).toHaveLength(1)
    expect(names.filter((name) => name === 'Projects')).toHaveLength(1)
    expect(names.filter((name) => name === 'Files')).toHaveLength(1)
    expect(hrefs.filter((href) => href === '/projects')).toHaveLength(1)
    expect(hrefs).not.toContain('/workspace/projects')
  })

  it('leads with the main entries and groups the dedicated views', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => lsResponse([
      { path: 'inbox', type: 'directory' },
      { path: 'projects', type: 'directory' },
      { path: 'research', type: 'directory' },
      { path: 'skills', type: 'directory' },
      { path: 'notes', type: 'directory' },
    ])))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Skills' })).toBeTruthy())

    expect(screen.getByText('Dedicated views')).toBeTruthy()
    expect(screen.getByText('Folders')).toBeTruthy()

    const links = screen.getAllByRole('link').map((link) => ({
      name: link.textContent?.trim(),
      href: link.getAttribute('href'),
    }))

    expect(links.find((link) => link.name === 'Projects')?.href).toBe('/projects')
    expect(links.find((link) => link.name === 'Files')?.href).toBe('/files')
    expect(links.find((link) => link.name === 'Inbox')?.href).toBe('/inbox')
    expect(links.find((link) => link.name === 'Skills')?.href).toBe('/skills')
    expect(links.find((link) => link.name === 'Research')?.href).toBe('/research')
    expect(links.find((link) => link.name === 'Notes')?.href).toBe('/workspace/notes')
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
