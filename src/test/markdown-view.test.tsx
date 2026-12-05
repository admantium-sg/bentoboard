import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MarkdownView } from '../components/markdown/MarkdownView'

afterEach(() => {
  cleanup()
})

describe('the markdown view', () => {
  it('shows the frontmatter as a list of fields', () => {
    const content = [
      '---',
      'name: code-brainstorm',
      'description: Brainstorm new features for git projects.',
      '---',
      '',
      '# Git Project Feature Brainstorming',
      '',
      'The body of the document.',
      '',
    ].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    expect(screen.getByText('name')).toBeTruthy()
    expect(screen.getByText('code-brainstorm')).toBeTruthy()
    expect(screen.getByText('description')).toBeTruthy()
    expect(screen.getByText('Brainstorm new features for git projects.')).toBeTruthy()

    // the body is still there
    expect(screen.getByText('Git Project Feature Brainstorming')).toBeTruthy()
    expect(screen.getByText('The body of the document.')).toBeTruthy()

    // the fences are not rules
    expect(container.querySelectorAll('hr')).toHaveLength(0)
  })

  it('shows a nested object as json', () => {
    const content = [
      '---',
      'metadata:',
      '  { "openclaw": { "emoji": "🧠" } }',
      '---',
      '',
      '# Body',
      '',
    ].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    expect(screen.getByText('{"openclaw":{"emoji":"🧠"}}')).toBeTruthy()
    expect(container.querySelectorAll('hr')).toHaveLength(0)
  })

  it('separates the fields from the body with a fence', () => {
    const content = '---\nname: skill\n---\n\n# Body\n'

    const { container } = render(<MarkdownView content={content} />)

    const fence = container.querySelector('.frontmatter-fence')
    expect(fence).toBeTruthy()

    // the fence stands between the fields and the body
    const list = container.querySelector('.frontmatter-list')
    expect(list).toBeTruthy()
    expect(list!.compareDocumentPosition(fence as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders a file without frontmatter as before', () => {
    const content = '# Plain document\n\nJust text.\n'

    const { container } = render(<MarkdownView content={content} />)

    expect(screen.getByText('Plain document')).toBeTruthy()
    expect(screen.getByText('Just text.')).toBeTruthy()
    expect(container.querySelector('.frontmatter-list')).toBeNull()
    expect(container.querySelector('.frontmatter-fence')).toBeNull()
  })

  it('shows a malformed frontmatter as it is and still renders the body', () => {
    const content = '---\nname: [unclosed\n---\n\n# The body\n\nStill readable.\n'

    const { container } = render(<MarkdownView content={content} />)

    expect(screen.getByText('name: [unclosed')).toBeTruthy()
    expect(screen.getByText('The body')).toBeTruthy()
    expect(screen.getByText('Still readable.')).toBeTruthy()
    expect(container.querySelectorAll('hr')).toHaveLength(0)
  })

  it('renders an empty frontmatter without an error', () => {
    const content = '---\n---\n\n# Body\n'

    const { container } = render(<MarkdownView content={content} />)

    expect(screen.getByText('Body')).toBeTruthy()
    expect(container.querySelector('.frontmatter-list')).toBeNull()
  })

  it('renders a single newline as a line break', () => {
    const content = [
      '**Last Updated:** December 5, 2026',
      '**Research Period:** April–December 2026',
      '',
    ].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    // The two labels are on their own lines, not one paragraph.
    expect(container.querySelectorAll('br')).toHaveLength(1)
    expect(container.querySelector('p')!.textContent).toContain('Last Updated')
  })

  it('keeps a paragraph of a hard-wrapped file readable', () => {
    const content = 'A paragraph that is hard-wrapped\nover two lines.\n'

    const { container } = render(<MarkdownView content={content} />)

    expect(container.querySelectorAll('br')).toHaveLength(1)
  })
})
