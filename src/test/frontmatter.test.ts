import { describe, expect, it } from 'vitest'

import { frontmatterTitle, splitFrontmatter } from '../lib/frontmatter'

describe('the frontmatter of a markdown file', () => {
  it('separates the fields from the body', () => {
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

    const { fields, body, raw, error } = splitFrontmatter(content)

    expect(error).toBeNull()
    expect(raw).toBeNull()
    expect(fields).toEqual([
      { key: 'name', value: 'code-brainstorm' },
      { key: 'description', value: 'Brainstorm new features for git projects.' },
    ])
    expect(body).toBe('\n# Git Project Feature Brainstorming\n\nThe body of the document.\n')
  })

  it('reads a nested object as a field', () => {
    const content = [
      '---',
      'name: code-brainstorm',
      'metadata:',
      '  { "openclaw": { "emoji": "🧠", "os": ["linux", "darwin"] } }',
      '---',
      '',
      '# Body',
      '',
    ].join('\n')

    const { fields, error } = splitFrontmatter(content)

    expect(error).toBeNull()
    expect(fields).toHaveLength(2)
    expect(fields?.[1].key).toBe('metadata')
    expect(fields?.[1].value).toEqual({ openclaw: { emoji: '🧠', os: ['linux', 'darwin'] } })
  })

  it('leaves a file without frontmatter alone', () => {
    const content = '# Plain document\n\nJust text.\n'

    const { fields, body, raw, error } = splitFrontmatter(content)

    expect(fields).toBeNull()
    expect(raw).toBeNull()
    expect(error).toBeNull()
    expect(body).toBe(content)
  })

  it('does not mistake a rule for a frontmatter block', () => {
    const content = '# Title\n\n---\n\nText after a rule.\n'

    const { fields, body } = splitFrontmatter(content)

    expect(fields).toBeNull()
    expect(body).toBe(content)
  })

  it('reads an empty frontmatter without an error', () => {
    const content = '---\n---\n\n# Body\n'

    const { fields, body, error } = splitFrontmatter(content)

    expect(error).toBeNull()
    expect(fields).toEqual([])
    expect(body).toBe('\n# Body\n')
  })

  it('keeps the body when the yaml is malformed', () => {
    const content = '---\nname: [unclosed\n---\n\n# Body\n'

    const { fields, body, raw, error } = splitFrontmatter(content)

    expect(fields).toBeNull()
    expect(raw).toBe('name: [unclosed')
    expect(error).not.toBeNull()
    expect(body).toBe('\n# Body\n')
  })

  it('keeps the body when the frontmatter is not a list of fields', () => {
    const content = '---\n- one\n- two\n---\n\n# Body\n'

    const { fields, body, raw, error } = splitFrontmatter(content)

    expect(fields).toBeNull()
    expect(raw).toBe('- one\n- two')
    expect(error).not.toBeNull()
    expect(body).toBe('\n# Body\n')
  })
})

describe('the title of a file with frontmatter', () => {
  it('comes from the name field', () => {
    const { fields } = splitFrontmatter('---\nname: code-brainstorm\n---\n\n# Body\n')
    expect(frontmatterTitle(fields, 'fallback')).toBe('code-brainstorm')
  })

  it('comes from the title field when there is no name', () => {
    const { fields } = splitFrontmatter('---\ntitle: The Title\n---\n\n# Body\n')
    expect(frontmatterTitle(fields, 'fallback')).toBe('The Title')
  })

  it('falls back when the field is missing or empty', () => {
    const withoutField = splitFrontmatter('---\ndescription: Only a description\n---\n\n# Body\n')
    expect(frontmatterTitle(withoutField.fields, 'fallback')).toBe('fallback')

    const empty = splitFrontmatter('---\nname: "   "\n---\n\n# Body\n')
    expect(frontmatterTitle(empty.fields, 'fallback')).toBe('fallback')
  })

  it('falls back when the file has no frontmatter', () => {
    const { fields } = splitFrontmatter('# Body\n')
    expect(frontmatterTitle(fields, 'fallback')).toBe('fallback')
  })
})
