import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn() }),
}))

describe('desktop sidebar', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('links to Inbox, Drafts and Research', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))

    const { Sidebar } = await import('../components/layout/Sidebar')
    render(createElement(Sidebar))

    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).toContain('/inbox')
    expect(hrefs).toContain('/drafts')
    expect(hrefs).toContain('/research')
  })
})
