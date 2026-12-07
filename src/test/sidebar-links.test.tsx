import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useBentoStore } from '../lib/store'

const navigation = vi.hoisted(() => ({ pathname: '/' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}))

function gitStatusResponse(): Response {
  return new Response(JSON.stringify({
    repoPath: '/tmp/repo',
    branch: 'main',
    ahead: 0,
    lastPushAt: null,
    lastResult: 'ok',
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('desktop sidebar', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    navigation.pathname = '/'
    useBentoStore.setState({ sidebarCollapsed: false })
  })

  it('shows the menu in the order inbox, projects, skills, research', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())

    const links = screen.getAllByRole('link').map((link) => link.textContent?.trim())
    const order = ['Inbox', 'Projects', 'Skills', 'Research']
    const positions = order.map((name) => links.indexOf(name))

    expect(positions.every((position) => position >= 0)).toBe(true)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('links every menu entry to its own view', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Research' })).toBeTruthy())

    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))

    expect(hrefs).toContain('/inbox')
    expect(hrefs).toContain('/projects')
    expect(hrefs).toContain('/skills')
    expect(hrefs).toContain('/research')
    expect(hrefs).toContain('/file-list')
    expect(hrefs).toContain('/file-explorer')
    expect(hrefs).toContain('/settings')
  })

  it('keeps the file list and the file explorer in their own bar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'File List' })).toBeTruthy())

    const links = screen.getAllByRole('link').map((link) => ({
      name: link.textContent?.trim(),
      href: link.getAttribute('href'),
    }))

    expect(links.find((link) => link.name === 'File List')?.href).toBe('/file-list')
    expect(links.find((link) => link.name === 'File Explorer')?.href).toBe('/file-explorer')
  })

  it('shows no folders of the repository and no boards', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Projects' })).toBeTruthy())

    const names = screen.getAllByRole('link').map((link) => link.textContent?.trim())
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))

    expect(names.filter((name) => name === 'Boards')).toHaveLength(0)
    expect(names.filter((name) => name === 'Dedicated views')).toHaveLength(0)
    expect(names.filter((name) => name === 'Folders')).toHaveLength(0)
    expect(hrefs.filter((href) => href?.startsWith('/workspace/'))).toHaveLength(0)
  })

  it('shows only the icons, no labels, when the sidebar is collapsed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))
    useBentoStore.setState({ sidebarCollapsed: true })

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())

    for (const name of ['Inbox', 'Projects', 'Skills', 'Research', 'File List', 'File Explorer', 'Settings']) {
      expect(screen.getByRole('link', { name }).textContent?.trim()).toBe('')
    }
  })

  it('left-aligns the collapse and the theme label with the menu labels', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Research' })).toBeTruthy())

    const collapse = screen.getByTitle('Collapse')
    const theme = screen.getByTitle(/^Switch to /)

    // A button is centred by the browser default, so both rows carry text-left.
    expect(collapse.className).toContain('text-left')
    expect(theme.className).toContain('text-left')
  })

  it('keeps the collapsed rail without labels', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))
    useBentoStore.setState({ sidebarCollapsed: true })

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Inbox' })).toBeTruthy())

    expect(screen.getByTitle('Expand').textContent?.trim()).toBe('')
  })

  it('puts the settings at the bottom of the bar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => gitStatusResponse()))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    await waitFor(() => expect(screen.getByRole('link', { name: 'Settings' })).toBeTruthy())

    const names = screen.getAllByRole('link').map((link) => link.textContent?.trim())
    expect(names[names.length - 1]).toBe('Settings')
  })
})
