import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('skills page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('lists documents from the skills folder of the connected repository', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      docs: [{
        path: 'skills/git/safe-commits.md',
        title: 'safe-commits',
        category: 'skills',
        project: 'skills/git',
        modifiedAt: '2026-01-01T00:00:00Z',
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })))

    const { default: SkillsPage } = await import('../app/(app)/skills/page')
    render(createElement(SkillsPage))

    expect(await screen.findByText('safe-commits')).toBeTruthy()
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /safe-commits/ }).getAttribute('href'))
        .toBe('/docs/skills/git/safe-commits.md')
    })
  })
})
