import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { formatLabel, readVersion, UNKNOWN_COMMIT, UNKNOWN_VERSION } from '../lib/version'

const navigation = vi.hoisted(() => ({ pathname: '/settings', push: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push, replace: vi.fn(), prefetch: vi.fn() }),
}))

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('the version of the build', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('builds the label from the version and the commit', () => {
    expect(formatLabel('0.2.1', 'f4908e6')).toBe('v0.2.1 • f4908e6')
  })

  it('reads the values from the build metadata', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '0.2.1')
    vi.stubEnv('NEXT_PUBLIC_COMMIT_HASH', 'f4908e6')

    expect(readVersion()).toEqual({
      version: '0.2.1',
      commit: 'f4908e6',
      label: 'v0.2.1 • f4908e6',
    })
  })

  it('falls back to dev when the commit is unknown', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '0.2.1')
    vi.stubEnv('NEXT_PUBLIC_COMMIT_HASH', '')

    const version = readVersion()
    expect(version.commit).toBe(UNKNOWN_COMMIT)
    expect(version.label).toBe(`v0.2.1 • ${UNKNOWN_COMMIT}`)
  })

  it('falls back when the build has no metadata at all', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', undefined)
    vi.stubEnv('NEXT_PUBLIC_COMMIT_HASH', undefined)

    const version = readVersion()
    expect(version.version).toBe(UNKNOWN_VERSION)
    expect(version.label).toBe(`v${UNKNOWN_VERSION} • ${UNKNOWN_COMMIT}`)
  })
})

describe('the version in the app', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('shows the label in the footer of the start page', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '0.2.1')
    vi.stubEnv('NEXT_PUBLIC_COMMIT_HASH', 'f4908e6')

    // the start page reads the session: the fetch must answer, or the state
    // update lands outside of act()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))

    const { Landing } = await import('../components/layout/Landing')
    render(createElement(Landing))

    expect(screen.getByText('v0.2.1 • f4908e6')).toBeTruthy()
    // the session is read: the sign-in button is there when the session is gone
    await screen.findByRole('link', { name: 'Sign in with GitHub' })
  })

  it('shows the label below the theme selector in the settings', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '0.2.1')
    vi.stubEnv('NEXT_PUBLIC_COMMIT_HASH', 'f4908e6')

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/kanban/projects')) return jsonResponse({ projects: [] })
      if (url.includes('/api/github/connection')) {
        return jsonResponse({
          connected: false,
          repository: '',
          branch: '',
          status: null,
        })
      }
      if (url.includes('/api/git/last-commit')) return jsonResponse({ commit: null })
      return jsonResponse({ error: 'not found' }, 404)
    }))

    const { default: SettingsPage } = await import('../app/(app)/settings/page')
    render(createElement(SettingsPage))

    const heading = await screen.findByRole('heading', { name: 'Appearance' })
    const section = heading.closest('div')
    expect(section?.textContent).toContain('v0.2.1 • f4908e6')
  })
})
