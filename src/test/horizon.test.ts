import { describe, expect, it } from 'vitest'

import {
  addHorizon,
  HorizonRegistryError,
  horizonsFileContent,
  isValidHorizonName,
  landsBeforeInList,
  moveHorizon,
  parseHorizons,
  PRESET_HORIZONS,
  registryError,
  removeHorizon,
  renameHorizon,
  renameHorizonWithBoth,
  setTicketHorizon,
  ticketHorizon,
} from '../lib/horizon'

const REGISTRY = `---
horizons:
  - week
  - month
  - future
---

# Horizons

The horizons of the workspace.
`

const TICKET = `---
order: 188
priority: medium
type: feature
source: "requested 2026-12-24"
---

# BENTO-188 Manage the Horizons

## Description

The body of the ticket.
`

describe('the registry of the horizons', () => {
  it('reads the names in their order', () => {
    expect(parseHorizons(REGISTRY)).toEqual(['week', 'month', 'future'])
  })

  it('holds no horizon without a registry', () => {
    expect(parseHorizons('')).toEqual([])
    expect(parseHorizons('# Horizons\n')).toEqual([])
    expect(parseHorizons('---\nnames:\n  - week\n---\n')).toEqual([])
  })

  it('reads a name that is not a list', () => {
    expect(parseHorizons('---\nhorizons: week\n---\n')).toEqual(['week'])
  })

  it('ignores a broken name', () => {
    expect(parseHorizons('---\nhorizons:\n  - week\n  - ""\n  - 7\n---\n')).toEqual(['week'])
  })

  it('writes the names and keeps the body', () => {
    const content = horizonsFileContent(['week', 'month', 'future'], REGISTRY)
    expect(parseHorizons(content)).toEqual(['week', 'month', 'future'])
    expect(content).toContain('# Horizons')
  })

  it('writes a registry that does not exist yet', () => {
    const content = horizonsFileContent([...PRESET_HORIZONS])
    expect(parseHorizons(content)).toEqual(['week', 'month', 'future'])
  })

  it('keeps the other keys and the comments of the registry', () => {
    const source = `---
# the horizons of the workspace
horizons:
  - week
owner: Sebastian
---

# Horizons
`
    const content = horizonsFileContent(['week', 'month'], source)
    expect(parseHorizons(content)).toEqual(['week', 'month'])
    expect(content).toContain('# the horizons of the workspace')
    expect(content).toContain('owner: Sebastian')
    expect(content).toContain('# Horizons')
  })

  it('names the reason why a registry cannot be read', () => {
    expect(registryError('---\nhorizons: [week\n---\n')).not.toBeNull()
    expect(registryError(REGISTRY)).toBeNull()
    expect(registryError('# Horizons\n')).toBeNull()
  })

  it('refuses to write a registry that cannot be read', () => {
    const broken = '---\nhorizons: [week\n---\n\n# Horizons\n'
    expect(() => horizonsFileContent(['month'], broken)).toThrow(HorizonRegistryError)
  })

  it('keeps the shape of a registry that holds its names in a flow mapping', () => {
    const flow = '---\n{horizons: [week, month]}\n---\n\n# Horizons\n'
    const content = horizonsFileContent(['month', 'week'], flow)
    expect(parseHorizons(content)).toEqual(['month', 'week'])
    // The block stays valid YAML.
    expect(registryError(content)).toBeNull()
  })

  it('writes the names into a registry whose frontmatter carries no key of its own', () => {
    const source = '---\nowner: Sebastian\n---\n\n# Horizons\n'
    const content = horizonsFileContent(['week', 'month'], source)
    expect(parseHorizons(content)).toEqual(['week', 'month'])
    expect(content).toContain('owner: Sebastian')
  })
})

describe('the horizon of a ticket', () => {
  it('reads the key of the frontmatter', () => {
    expect(ticketHorizon(setTicketHorizon(TICKET, 'week'))).toBe('week')
  })

  it('reads the key of the horizon whatever the case it is written in', () => {
    expect(ticketHorizon('---\nHorizon: week\n---\n')).toBe('week')
  })

  it('replaces the key of the horizon when it is written in another case', () => {
    const written = setTicketHorizon('---\nHorizon: week\n---\n', 'month')

    expect(ticketHorizon(written)).toBe('month')
    expect(written.match(/^horizon:/gim)).toHaveLength(1)
    expect(written).not.toContain('Horizon')
  })

  it('belongs to no horizon without the key', () => {
    expect(ticketHorizon(TICKET)).toBeNull()
    expect(ticketHorizon('')).toBeNull()
    expect(ticketHorizon('---\nhorizon: ""\n---\n')).toBeNull()
  })

  it('replaces the key when the file carries one', () => {
    const once = setTicketHorizon(TICKET, 'week')
    const twice = setTicketHorizon(once, 'month')
    expect(ticketHorizon(twice)).toBe('month')
    expect(twice).not.toContain('week')
  })

  it('removes the key when the horizon is cleared', () => {
    const withHorizon = setTicketHorizon(TICKET, 'week')
    const cleared = setTicketHorizon(withHorizon, null)
    expect(ticketHorizon(cleared)).toBeNull()
    expect(cleared).not.toContain('horizon:')
  })

  it('keeps the body and the other keys', () => {
    const written = setTicketHorizon(TICKET, 'week')
    expect(written).toContain('# BENTO-188 Manage the Horizons')
    expect(written).toContain('## Description')
    expect(written).toContain('order: 188')
    expect(written).toContain('type: feature')
  })

  it('adds the key to a file without a frontmatter', () => {
    const written = setTicketHorizon('# A ticket\n', 'week')
    expect(ticketHorizon(written)).toBe('week')
    expect(written).toContain('# A ticket')
  })

  it('keeps the comments and the quoting of the other keys', () => {
    const source = `---
order: 188
# the priority of the ticket
priority: "medium"
---

# A ticket
`
    const written = setTicketHorizon(source, 'week')
    expect(written).toContain('# the priority of the ticket')
    expect(written).toContain('priority: "medium"')
    expect(written).toContain('order: 188')
    expect(ticketHorizon(written)).toBe('week')
  })

  it('keeps the keys of a broken frontmatter', () => {
    const source = `---
order: 188
type: [feature
---

# A ticket
`
    const written = setTicketHorizon(source, 'week')
    expect(written).toContain('order: 188')
    expect(written).toContain('type: [feature')
    expect(written).toContain('horizon: week')
    expect(written).toContain('# A ticket')
  })

  it('removes the key of a broken frontmatter', () => {
    const source = `---
order: 188
horizon: week
type: [feature
---

# A ticket
`
    const cleared = setTicketHorizon(source, null)
    expect(cleared).not.toContain('horizon:')
    expect(cleared).toContain('order: 188')
    expect(cleared).toContain('type: [feature')
  })

  it('keeps the comment behind the key of the horizon', () => {
    const source = '---\nhorizon: week # the window of the work\n---\n\n# Ticket\n'
    const content = setTicketHorizon(source, 'month')
    expect(ticketHorizon(content)).toBe('month')
    expect(content).toContain('# the window of the work')
  })

  it('removes the key of a frontmatter that holds it in a flow mapping', () => {
    const source = `---
{order: 188, horizon: week}
---

# A ticket
`
    const cleared = setTicketHorizon(source, null)
    expect(ticketHorizon(cleared)).toBeNull()
    expect(cleared).toContain('order: 188')
  })

  it('writes the key into a frontmatter that holds its keys in a flow mapping', () => {
    const source = `---
{order: 188, title: "The: ticket"}
---

# A ticket
`
    const written = setTicketHorizon(source, 'month')
    expect(ticketHorizon(written)).toBe('month')
    // The other keys keep their place and the block stays valid YAML.
    expect(written).toContain('{ order: 188, title: "The: ticket", horizon: month }')
    expect(written).toContain('# A ticket')
  })

  it('writes the key into a frontmatter that holds no map', () => {
    const source = `---
- a
- b
---

# A ticket
`
    // The block is no map: the key is written as a line of it, so the lines of
    // the block survive the write.
    const written = setTicketHorizon(source, 'week')
    expect(written).toContain('- a')
    expect(written).toContain('horizon: week')
    expect(written).toContain('# A ticket')
  })

  it('keeps the comments and the quoting of a frontmatter that holds the key in a flow mapping', () => {
    const source = `---
{order: 188, title: "The: ticket", horizon: week} # the keys of the ticket
---

# A ticket
`
    const written = setTicketHorizon(source, 'month')
    expect(ticketHorizon(written)).toBe('month')
    expect(written).toContain('# the keys of the ticket')
    expect(written).toContain('"The: ticket"')
    expect(written).toContain('order: 188')
  })
})

describe('the order of the horizons', () => {
  it('adds a name at its end', () => {
    expect(addHorizon(['week'], 'month')).toEqual(['week', 'month'])
    expect(addHorizon(['week'], 'week')).toEqual(['week'])
  })

  it('renames a horizon in its place', () => {
    expect(renameHorizon(['week', 'month'], 'week', 'future')).toEqual(['future', 'month'])
  })

  it('carries both names while a horizon is renamed', () => {
    // The new name takes the place of the old one, the old one stands behind
    // it: a ticket that names the old horizon stays inside the registry.
    expect(renameHorizonWithBoth(['week', 'month'], 'week', 'future')).toEqual(['future', 'week', 'month'])
    expect(renameHorizonWithBoth(['month'], 'nope', 'future')).toEqual(['month'])
  })

  it('removes a horizon and keeps the others', () => {
    expect(removeHorizon(['week', 'month'], 'week')).toEqual(['month'])
  })

  it('moves a horizon to another place', () => {
    expect(moveHorizon(['week', 'month', 'future'], 'week', 2)).toEqual(['month', 'future', 'week'])
    expect(moveHorizon(['week', 'month'], 'week', 0)).toEqual(['week', 'month'])
    expect(moveHorizon(['week', 'month'], 'month', 9)).toEqual(['week', 'month'])
  })
})

describe('the name of a horizon', () => {
  it('is a plain name', () => {
    expect(isValidHorizonName('week')).toBe(true)
    expect(isValidHorizonName('next-sprint_2')).toBe(true)
  })

  it('is not a path or an empty name', () => {
    expect(isValidHorizonName('')).toBe(false)
    expect(isValidHorizonName('a/b')).toBe(false)
    expect(isValidHorizonName('a b')).toBe(false)
    expect(isValidHorizonName('x'.repeat(41))).toBe(false)
  })
})

describe('the place of a dropped horizon', () => {
  it('lands before the target when the pointer is above its centre', () => {
    expect(landsBeforeInList({ y: 40 }, { top: 50, height: 100 })).toBe(true)
  })

  it('lands after the target when the pointer is below its centre', () => {
    expect(landsBeforeInList({ y: 120 }, { top: 50, height: 100 })).toBe(false)
  })

  it('lands after the target when the pointer is on its centre', () => {
    // the centre of the target is the border: the pointer is not above it
    expect(landsBeforeInList({ y: 100 }, { top: 50, height: 100 })).toBe(false)
  })
})
