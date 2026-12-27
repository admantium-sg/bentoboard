import { describe, it, expect } from 'vitest'
import { parseTicketMarkdown, parseTicketName, ticketIdFromFilename } from '../lib/parsers/ticketParser'
import { ticketHorizon } from '../lib/horizon'

describe('ticketParser', () => {
  it('parses the visible sections of a ticket', () => {
    const content = `---
priority: low
---

# DASH-019 Dark Mode

## Description
Add a toggle.

## Tasks
- [x] Add button
- [ ] Detect preference

## Acceptance Criteria
- [x] Toggle works
- [ ] Dark theme applies

## Questions & Assumption Check
- [ ] Which theme wins?
- [x] CSS variables exist

## Metadata
- Priority: high

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| backlog | 2026-04-20 18:24:00 | Self-drafted |

## Attempts
| # | Phase | Question/Block | Attempts | Resolution |
|---|-------|------------------|----------|------------|
| 1 | in-progress | How? | 3 | Variables |
`
    const result = parseTicketMarkdown(content, '/workspace/projects/dashboard/in-progress/DASH-019-dark-mode.md', {
      phase: 'in-progress',
      project: 'dashboard',
    })

    expect(result.error).toBeUndefined()
    expect(result.ticket?.id).toBe('DASH-019')
    expect(result.ticket?.title).toBe('DASH-019 Dark Mode')
    expect(result.ticket?.description).toBe('Add a toggle.')
    expect(result.ticket?.tasks).toEqual([
      { checked: true, text: 'Add button', line: 11 },
      { checked: false, text: 'Detect preference', line: 12 },
    ])
    expect(result.ticket?.acceptanceCriteria).toEqual([
      { checked: true, text: 'Toggle works' },
      { checked: false, text: 'Dark theme applies' },
    ])
    expect(result.ticket?.questions).toEqual(['Which theme wins?'])
    expect(result.ticket?.assumptions).toEqual(['CSS variables exist'])
    expect(result.ticket?.priority).toBe('low')
    expect(result.ticket?.phaseHistory).toHaveLength(1)
    expect(result.ticket?.attempts).toHaveLength(1)
  })

  it('keeps zero padding from the filename', () => {
    const result = parseTicketMarkdown('# Test\n', '/workspace/TEST-001-test.md')
    expect(result.ticket?.id).toBe('TEST-001')
    expect(result.ticket?.number).toBe(1)
  })

  it('uses caller context for phase and project', () => {
    const result = parseTicketMarkdown('# Test\n', '/workspace/TEST-001-test.md', { phase: 'done', project: 'demo' })
    expect(result.ticket?.phase).toBe('done')
    expect(result.ticket?.project).toBe('demo')
  })

  it('skips dash-only table separator rows', () => {
    const content = `# Test

## Phase History
| Phase | Date | Notes |
|-------|------|-------|
| backlog | 2026-04-20 18:24:00 | Self-drafted |
`
    const result = parseTicketMarkdown(content, '/workspace/TEST-001-test.md')
    expect(result.ticket?.phaseHistory).toEqual([
      { phase: 'backlog', date: '2026-04-20 18:24:00', notes: 'Self-drafted' },
    ])
  })
})

describe('the horizon of a parsed ticket', () => {
  it('reads the horizon in the reader of the model of the horizons', () => {
    const content = `---
Horizon: week
---

# DASH-019 Dark Mode
`
    const result = parseTicketMarkdown(content, '/workspace/projects/dashboard/in-progress/DASH-019-dark-mode.md', {
      phase: 'in-progress',
      project: 'dashboard',
    })

    // The reader of the model and the parser name the same horizon, so the
    // card of the ticket and the members of the horizon agree.
    expect(result.ticket?.horizon).toBe('week')
    expect(ticketHorizon(content)).toBe('week')
  })

  it('reads no horizon out of a ticket without the key', () => {
    const content = `---
priority: low
---

# DASH-019 Dark Mode
`
    const result = parseTicketMarkdown(content, '/workspace/projects/dashboard/in-progress/DASH-019-dark-mode.md')

    expect(result.ticket?.horizon).toBeUndefined()
  })
})

describe('parseTicketName', () => {
  it('reads the id, acronym and number from a ticket file name', () => {
    expect(parseTicketName('DASH-019-dark-mode.md')).toEqual({
      id: 'DASH-019',
      acronym: 'DASH',
      number: 19,
      slugTitle: 'dark mode',
    })
  })

  it('reads a file name that carries no title', () => {
    expect(parseTicketName('DASH-019.md')?.id).toBe('DASH-019')
  })

  it('reads the symbol of a blocked ticket', () => {
    const parsed = parseTicketName('DASH-019-⏳-waiting.md')
    expect(parsed?.symbol).toBe('⏳')
    expect(parsed?.slugTitle).toBe('waiting')
  })

  it('returns null for a file that is not a ticket', () => {
    expect(parseTicketName('notes.md')).toBeNull()
    expect(parseTicketName('readme.txt')).toBeNull()
    expect(ticketIdFromFilename('notes.md')).toBeNull()
  })
})
