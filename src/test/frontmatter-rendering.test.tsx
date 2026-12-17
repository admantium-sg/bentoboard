import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MarkdownView } from '../components/markdown/MarkdownView'

afterEach(() => {
  cleanup()
})

const frontmatter = (...lines: string[]): string =>
  ['---', ...lines, '---', '', '# Body', ''].join('\n')

describe('the frontmatter of a document', () => {
  it('shows a date as a date', () => {
    render(<MarkdownView content={frontmatter('date: 2026-01-24')} />)

    const date = screen.getByText('2026-01-24')
    expect(date.tagName).toBe('TIME')
    expect(date.getAttribute('datetime')).toBe('2026-01-24')
  })

  it('shows a url as a link that opens in a new tab', () => {
    render(<MarkdownView content={frontmatter('source: https://example.de/a')} />)

    const link = screen.getByText('https://example.de/a')
    expect(link.getAttribute('href')).toBe('https://example.de/a')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noreferrer')
  })

  it('shows a path inside the workspace as a link to the document', () => {
    render(<MarkdownView content={frontmatter('related: bentoboard/inbox/a-note.md')} />)

    const link = screen.getByText('bentoboard/inbox/a-note.md')
    expect(link.getAttribute('href')).toBe('/docs/bentoboard/inbox/a-note.md')
    expect(link.getAttribute('target')).toBeNull()
  })

  it('does not offer a path outside the workspace as a link', () => {
    const { container } = render(<MarkdownView content={frontmatter('related: ../../etc/passwd')} />)

    expect(container.querySelectorAll('.frontmatter-link')).toHaveLength(0)
    expect(screen.getByText('../../etc/passwd')).toBeTruthy()
  })

  it('shows a list of links as links', () => {
    const content = [
      '---',
      'links:',
      '  - https://example.de/a',
      '  - https://example.de/b',
      '---',
      '',
      '# Body',
      '',
    ].join('\n')

    render(<MarkdownView content={content} />)

    expect(screen.getByText('https://example.de/a').getAttribute('href')).toBe('https://example.de/a')
    expect(screen.getByText('https://example.de/b').getAttribute('href')).toBe('https://example.de/b')
  })

  it('shows a list of tags as chips without the hash', () => {
    const content = [
      '---',
      'tags:',
      '  - "#ai"',
      '  - "#code"',
      '---',
      '',
      '# Body',
      '',
    ].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    expect(screen.getByText('ai')).toBeTruthy()
    expect(screen.getByText('code')).toBeTruthy()
    expect(container.querySelectorAll('.frontmatter-tag')).toHaveLength(2)
    expect(screen.queryByText('#ai')).toBeNull()
  })

  it('shows a string of tags as chips', () => {
    render(<MarkdownView content={frontmatter('tags: "#ai #code"')} />)

    expect(screen.getByText('ai')).toBeTruthy()
    expect(screen.getByText('code')).toBeTruthy()
  })

  it('shows a ticket reference as a reference', () => {
    render(<MarkdownView content={frontmatter('related: BENTO-111')} />)

    const ticket = screen.getByText('BENTO-111')
    expect(ticket.className).toContain('frontmatter-ticket')
    expect(ticket.tagName).toBe('SPAN')
  })

  it('keeps the fields that are none of the three shapes', () => {
    const content = [
      '---',
      'name: code-brainstorm',
      'description: Brainstorm new features for git projects.',
      'metadata:',
      '  { "openclaw": { "emoji": "🧠" } }',
      '---',
      '',
      '# Body',
      '',
    ].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    expect(screen.getByText('code-brainstorm')).toBeTruthy()
    expect(screen.getByText('Brainstorm new features for git projects.')).toBeTruthy()
    expect(screen.getByText('{"openclaw":{"emoji":"🧠"}}')).toBeTruthy()
    expect(container.querySelectorAll('.frontmatter-tag')).toHaveLength(0)
    expect(container.querySelectorAll('.frontmatter-link')).toHaveLength(0)
  })

  it('changes nothing for a file without a frontmatter', () => {
    const { container } = render(<MarkdownView content={'# Body\n\nThe body.\n'} />)

    expect(container.querySelectorAll('.frontmatter-list')).toHaveLength(0)
    expect(screen.getByText('The body.')).toBeTruthy()
  })
})
