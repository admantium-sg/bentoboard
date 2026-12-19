import { describe, it, expect } from 'vitest'
import { parseTicketMarkdown } from '../lib/parsers/ticketParser'
import { orderInContent, setOrderInMetadata } from '../lib/kanban-order'

/**
 * The metadata of a ticket lives in its frontmatter: `order`, `priority` and
 * `type`. The `## Metadata` section stays the fallback for a repository that
 * was not migrated.
 */

const withFrontmatter = `---
order: 129
priority: high
type: feature
---

# BENTO-093 Clickable checkboxes

## Description
The box of a task item is a control.

## Metadata
- Source: the operator

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| to-do | 2026-12-15 19:52:47 |  |
`

const withSection = `# BENTO-093 Clickable checkboxes

## Description
The box of a task item is a control.

## Metadata
- Priority: high
- Type: feature
- Order: 129

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| to-do | 2026-12-15 19:52:47 |  |
`

describe('ticketParser: the metadata out of the frontmatter', () => {
  it('reads the priority, the type and the rank out of the frontmatter', () => {
    const result = parseTicketMarkdown(withFrontmatter, '/workspace/projects/bentoboard/to-do/BENTO-093-clickable-checkboxes.md', {
      phase: 'to-do',
      project: 'bentoboard',
    })

    expect(result.ticket?.priority).toBe('high')
    expect(result.ticket?.metadata.priority).toBe('high')
    expect(result.ticket?.metadata.type).toBe('feature')
    expect(result.ticket?.metadata.order).toBe('129')
  })

  it('keeps the other keys of the section', () => {
    const result = parseTicketMarkdown(withFrontmatter, '/workspace/BENTO-093-clickable-checkboxes.md')
    expect(result.ticket?.metadata.Source).toBe('the operator')
  })

  it('lets the frontmatter win over the section', () => {
    const both = `---
order: 129
priority: high
---

# BENTO-093 Clickable checkboxes

## Metadata
- Priority: low
- Type: feature
- Order: 12
`
    const result = parseTicketMarkdown(both, '/workspace/BENTO-093-clickable-checkboxes.md')

    expect(result.ticket?.priority).toBe('high')
    expect(result.ticket?.metadata.priority).toBe('high')
    expect(result.ticket?.metadata.order).toBe('129')
    expect(result.ticket?.metadata.Priority).toBeUndefined()
    expect(result.ticket?.metadata.Order).toBeUndefined()
  })

  it('reads a ticket with a section and without a frontmatter as before', () => {
    const result = parseTicketMarkdown(withSection, '/workspace/BENTO-093-clickable-checkboxes.md')

    expect(result.ticket?.priority).toBe('high')
    expect(result.ticket?.metadata.Priority).toBe('high')
    expect(result.ticket?.metadata.Order).toBe('129')
    expect(result.ticket?.title).toBe('BENTO-093 Clickable checkboxes')
  })

  it('keeps the title of a file whose frontmatter carries a comment', () => {
    const content = `---
# A comment in the frontmatter
order: 129
---

# BENTO-093 Clickable checkboxes

## Description
Text.
`
    const result = parseTicketMarkdown(content, '/workspace/BENTO-093-clickable-checkboxes.md')

    expect(result.ticket?.title).toBe('BENTO-093 Clickable checkboxes')
    expect(result.ticket?.description).toBe('Text.')
    expect(result.ticket?.metadata.order).toBe('129')
  })
})

describe('ticketParser: the whole frontmatter', () => {
  const migrated = `---
order: 136
priority: medium
type: "feature / refactoring"
source: "reported 2026-12-16 with a screenshot — \\"timestamp for files in Inbox show the same date. cant be.\\""
related: "BENTO-132 (the first migration), \`src/lib/parsers/ticketParser.ts\`"
applies-to: the board of bentoboard
---

# BENTO-136 Metadata Section to Frontmatter

## Description
The section goes away.
`

  it('reads every key of the frontmatter into the metadata record', () => {
    const result = parseTicketMarkdown(migrated, '/workspace/BENTO-136-metadata-section-to-frontmatter.md')

    expect(result.ticket?.metadata.order).toBe('136')
    expect(result.ticket?.metadata.priority).toBe('medium')
    expect(result.ticket?.metadata.type).toBe('feature / refactoring')
    expect(result.ticket?.metadata.source).toBe(
      'reported 2026-12-16 with a screenshot — "timestamp for files in Inbox show the same date. cant be."'
    )
    expect(result.ticket?.metadata.related).toBe(
      'BENTO-132 (the first migration), `src/lib/parsers/ticketParser.ts`'
    )
    expect(result.ticket?.metadata['applies-to']).toBe('the board of bentoboard')
    expect(result.ticket?.priority).toBe('medium')
  })

  it('lets the frontmatter win over the section for every key', () => {
    const both = `---
order: 136
priority: medium
source: the frontmatter wins
---

# BENTO-136 Metadata Section to Frontmatter

## Metadata
- Priority: low
- Source: the section loses
- Related: the section fills what the frontmatter does not carry
`
    const result = parseTicketMarkdown(both, '/workspace/BENTO-136-metadata-section-to-frontmatter.md')

    expect(result.ticket?.metadata.priority).toBe('medium')
    expect(result.ticket?.metadata.source).toBe('the frontmatter wins')
    expect(result.ticket?.metadata.Related).toBe('the section fills what the frontmatter does not carry')
    expect(result.ticket?.metadata.Priority).toBeUndefined()
    expect(result.ticket?.metadata.Source).toBeUndefined()
    expect(result.ticket?.priority).toBe('medium')
  })

  it('keeps the section as the fallback for a ticket without a frontmatter', () => {
    const result = parseTicketMarkdown(withSection, '/workspace/BENTO-093-clickable-checkboxes.md')

    expect(result.ticket?.metadata.Priority).toBe('high')
    expect(result.ticket?.metadata.Order).toBe('129')
  })

  it('ignores a key of the frontmatter without a value', () => {
    const empty = `---
order: 136
source:
---

# BENTO-136 Metadata Section to Frontmatter

## Metadata
- Source: the section fills the empty key
`
    const result = parseTicketMarkdown(empty, '/workspace/BENTO-136-metadata-section-to-frontmatter.md')

    expect(result.ticket?.metadata.Source).toBe('the section fills the empty key')
  })
})

describe('kanban-order: the rank in the frontmatter', () => {
  it('reads the rank out of the frontmatter', () => {
    expect(orderInContent(withFrontmatter)).toBe(129)
  })

  it('reads the rank out of the section when the file has no frontmatter', () => {
    expect(orderInContent(withSection)).toBe(129)
  })

  it('gives the frontmatter the first word', () => {
    const both = `---
order: 129
---

# BENTO-093 Clickable checkboxes

## Metadata
- Order: 12
`
    expect(orderInContent(both)).toBe(129)
  })

  it('gives null for a file without a rank', () => {
    expect(orderInContent('# BENTO-093 Clickable checkboxes\n')).toBeNull()
    expect(orderInContent('---\norder: broken\n---\n\n# BENTO-093\n')).toBeNull()
  })

  it('writes the rank into the frontmatter', () => {
    const written = setOrderInMetadata(withFrontmatter, 130)

    expect(written).toContain('order: 130')
    expect(written).toContain('priority: high')
    expect(written).toContain('type: feature')
    expect(written).toContain('# BENTO-093 Clickable checkboxes')
    expect(written).toContain('- Source: the operator')
  })

  it('writes the rank into the frontmatter and not into the section', () => {
    const both = `---
order: 129
---

# BENTO-093 Clickable checkboxes

## Metadata
- Order: 12
- Source: the operator
`
    const written = setOrderInMetadata(both, 130)

    expect(written).toContain('order: 130')
    expect(written).not.toContain('- Order:')
    expect(written).toContain('- Source: the operator')
  })

  it('overwrites the rank of the frontmatter instead of adding a second one', () => {
    const written = setOrderInMetadata(setOrderInMetadata(withFrontmatter, 130), 131)

    expect(written.match(/^order:/gm)).toHaveLength(1)
    expect(written).toContain('order: 131')
    expect(written).not.toContain('order: 130')
  })

  it('creates the key when the frontmatter does not have it', () => {
    const content = `---
priority: high
---

# BENTO-093 Clickable checkboxes
`
    const written = setOrderInMetadata(content, 130)

    expect(written).toContain('order: 130')
    expect(written).toContain('priority: high')
    expect(written.indexOf('order:')).toBeLessThan(written.indexOf('priority:'))
  })

  it('writes the rank into the section when the file has no frontmatter', () => {
    const written = setOrderInMetadata(withSection, 130)

    expect(written).toContain('- Order: 130')
    expect(written.startsWith('---')).toBe(false)
    expect(written).toContain('- Priority: high')
  })

  it('creates the section when the file has neither a frontmatter nor a section', () => {
    const content = `# BENTO-093 Clickable checkboxes

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| to-do | 2026-12-15 19:52:47 |  |
`
    const written = setOrderInMetadata(content, 130)

    expect(written).toContain('## Metadata')
    expect(written).toContain('- Order: 130')
  })
})
