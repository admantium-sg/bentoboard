import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

function treeResponse(): Response {
  return new Response(JSON.stringify({
    path: 'research',
    count: 2,
    tree: [
      {
        name: 'bentoboard',
        path: 'bentoboard',
        type: 'directory',
        children: [
          { name: 'findings.md', path: 'bentoboard/findings.md', type: 'file', size: 64 },
        ],
      },
    ],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('research page', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('navigates the folders of the research folder', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: ResearchPage } = await import('../app/(app)/research/page')
    render(createElement(ResearchPage))

    expect(await screen.findByText('bentoboard')).toBeTruthy()
    expect(screen.getByText('findings.md')).toBeTruthy()
  })

  it('links a research file to the document editor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: ResearchPage } = await import('../app/(app)/research/page')
    render(createElement(ResearchPage))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'findings.md' }).getAttribute('href'))
        .toBe('/docs/research/bentoboard/findings.md')
    })
  })

  it('gives the search input the padding that keeps the text clear of the icon', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => treeResponse()))

    const { default: ResearchPage } = await import('../app/(app)/research/page')
    render(createElement(ResearchPage))

    const input = await screen.findByPlaceholderText('Search research...')
    expect(input.className).toContain('input-glass--icon')
    expect(input.className).not.toContain('pl-10')
  })
})
