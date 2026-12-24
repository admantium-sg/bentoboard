import { describe, it, expect } from 'vitest'
import { parseTicketMarkdown } from '../lib/parsers/ticketParser'
import { orderInContent, setTicketOrder } from '../lib/kanban-order'

/**
 * The metadata of a ticket lives in its frontmatter: `order`, `priority` and
 * `type`. The frontmatter is the only source — a `## Metadata` section is not
 * part of a ticket and its keys are not read.
 */

const withFrontmatter = `---
order: 129
priority: high
type: feature
---

# BENTO-093 Clickable checkboxes

## Description
The box of a task item is a control.

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| to-do | 2026-12-15 19:52:47 |  |
`

const withLegacySection = `# BENTO-093 Clickable checkboxes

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

  it('does not read a legacy metadata section', () => {
    const result = parseTicketMarkdown(withLegacySection, '/workspace/BENTO-093-clickable-checkboxes.md')

    expect(result.ticket?.metadata.Priority).toBeUndefined()
    expect(result.ticket?.metadata.Order).toBeUndefined()
    expect(result.ticket?.priority).toBe('medium')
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

  it('ignores a key of the frontmatter without a value', () => {
    const empty = `---
order: 136
source:
---

# BENTO-136 Metadata Section to Frontmatter
`
    const result = parseTicketMarkdown(empty, '/workspace/BENTO-136-metadata-section-to-frontmatter.md')

    expect(result.ticket?.metadata.source).toBeUndefined()
  })
})

describe('kanban-order: the rank in the frontmatter', () => {
  it('reads the rank out of the frontmatter', () => {
    expect(orderInContent(withFrontmatter)).toBe(129)
  })

  it('does not read the rank out of a legacy metadata section', () => {
    expect(orderInContent(withLegacySection)).toBeNull()
  })

  it('gives null for a file without a rank', () => {
    expect(orderInContent('# BENTO-093 Clickable checkboxes\n')).toBeNull()
    expect(orderInContent('---\norder: broken\n---\n\n# BENTO-093\n')).toBeNull()
  })

  it('writes the rank into the frontmatter', () => {
    const written = setTicketOrder(withFrontmatter, 130)

    expect(written).toContain('order: 130')
    expect(written).toContain('priority: high')
    expect(written).toContain('type: feature')
    expect(written).toContain('# BENTO-093 Clickable checkboxes')
  })

  it('overwrites the rank of the frontmatter instead of adding a second one', () => {
    const written = setTicketOrder(setTicketOrder(withFrontmatter, 130), 131)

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
    const written = setTicketOrder(content, 130)

    expect(written).toContain('order: 130')
    expect(written).toContain('priority: high')
    expect(written.indexOf('order:')).toBeLessThan(written.indexOf('priority:'))
  })

  it('creates the frontmatter when the file has none', () => {
    const written = setTicketOrder('# BENTO-093 Clickable checkboxes\n', 130)

    expect(written.startsWith('---\norder: 130\n---\n')).toBe(true)
    expect(written).toContain('# BENTO-093 Clickable checkboxes')
    expect(written).not.toContain('## Metadata')
  })

  it('takes the Order line of a legacy metadata section away', () => {
    const written = setTicketOrder(withLegacySection, 130)

    expect(written).toContain('order: 130')
    expect(written).not.toContain('- Order:')
  })
})
