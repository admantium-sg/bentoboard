import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

function treeResponse(): Response {
  return new Response(JSON.stringify({
    path: 'bentoboard/skills',
    count: 2,
    tree: [
      {
        name: 'git',
        path: 'git',
        type: 'directory',
        children: [
          { name: 'safe-commits.md', path: 'git/safe-commits.md', type: 'file', size: 120 },
        ],
      },
    ],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('skills page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('navigates the folders of the skills folder', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: SkillsPage } = await import('../app/(app)/skills/page')
    render(createElement(SkillsPage))

    expect(await screen.findByText('git')).toBeTruthy()
    expect(screen.getByText('safe-commits.md')).toBeTruthy()
  })

  it('links a skill file to the document editor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: SkillsPage } = await import('../app/(app)/skills/page')
    render(createElement(SkillsPage))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'safe-commits.md' }).getAttribute('href'))
        .toBe('/docs/bentoboard/skills/git/safe-commits.md')
    })
  })
})
