import { stringify as stringifyYaml } from 'yaml'

import { splitFrontmatter } from './frontmatter'

/**
 * The horizons of the workspace.
 *
 * A horizon is a named group of tickets that crosses the boards. The membership
 * of a ticket is the `horizon` key of its frontmatter — the file is the truth,
 * git is the history. The names and their order live in one file of the
 * workspace, `bentoboard/horizons.md`: the position of a name in the list is
 * the order of the horizon, so a horizon without a ticket exists.
 */

/** The key of the frontmatter of a ticket that carries its horizon. */
export const HORIZON_KEY = 'horizon'

/** The key of the frontmatter of the registry that carries the horizons. */
export const HORIZONS_KEY = 'horizons'

/** The horizons of a workspace that was created today. */
export const PRESET_HORIZONS = ['week', 'month', 'future'] as const

/** A horizon name: letters, digits, a dash or an underscore. */
const NAME_PATTERN = /^[A-Za-z0-9_-]{1,40}$/

/** Whether a name can be the name of a horizon. */
export function isValidHorizonName(name: unknown): name is string {
  return typeof name === 'string' && NAME_PATTERN.test(name)
}

/**
 * The names of the horizons of a registry, in their order.
 *
 * A registry without a frontmatter, with a broken one or with a name that is
 * not a list of strings holds no horizon — the registry of a workspace that was
 * never written stays empty.
 */
export function parseHorizons(content: string): string[] {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return []

  const field = fields.find((candidate) => candidate.key === HORIZONS_KEY)
  if (field === undefined) return []

  const values = Array.isArray(field.value) ? field.value : [field.value]
  const names: string[] = []
  for (const value of values) {
    if (typeof value !== 'string') continue
    const name = value.trim()
    if (name === '' || names.includes(name)) continue
    names.push(name)
  }
  return names
}

/** The body of a registry that was never written. */
const DEFAULT_BODY = `# Horizons

The horizons of the workspace. The position of a name in the list is its order.
`

/**
 * The content of the registry of the horizons.
 *
 * The body of an existing registry stays as it is — only the list of the names
 * is written.
 */
export function horizonsFileContent(names: string[], existing?: string): string {
  const fallback = existing ?? ''
  const { body } = splitFrontmatter(fallback)
  const text = body.trim() === '' ? DEFAULT_BODY : body
  const yaml = stringifyYaml({ [HORIZONS_KEY]: names }, { lineWidth: 0 }).replace(/\n+$/, '')
  return `---\n${yaml}\n---\n\n${text.replace(/^\s+/, '')}`.replace(/\n+$/, '\n')
}

/**
 * The horizon of a ticket: the `horizon` key of its frontmatter.
 *
 * A ticket without the key, with a broken key or with a key that holds
 * something else than a name belongs to no horizon.
 */
export function ticketHorizon(content: string): string | null {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return null

  const field = fields.find((candidate) => candidate.key === HORIZON_KEY)
  if (field === undefined) return null
  if (typeof field.value !== 'string') return null

  const name = field.value.trim()
  return name === '' ? null : name
}

/** The fences of the frontmatter block, the same ones the order of a ticket uses. */
const OPENING_FENCE = /^---[ \t]*\r?\n/
const CLOSING_FENCE = /^---[ \t]*(?:\r?\n|$)/m

/** A line of the frontmatter that carries the key of the horizon. */
const HORIZON_LINE = /^horizon[ \t]*:/i

/** The frontmatter block of a file, as the text between the two fences. */
interface FrontmatterBlock {
  /** The whole file up to the end of the opening fence. */
  head: string
  /** The lines of the block. */
  lines: string[]
  /** The closing fence and everything behind it. */
  tail: string
}

/**
 * The block of the frontmatter of a file, read as lines.
 *
 * The block is read as text and not as YAML: a broken block keeps its lines, so
 * a key that is written into it does not throw the other keys away.
 */
function frontmatterBlock(content: string): FrontmatterBlock | null {
  const opening = OPENING_FENCE.exec(content)
  if (opening === null) return null

  const rest = content.slice(opening[0].length)
  const closing = CLOSING_FENCE.exec(rest)
  if (closing === null) return null

  const raw = rest.slice(0, closing.index).replace(/\r?\n$/, '')
  return {
    head: content.slice(0, opening[0].length),
    lines: raw === '' ? [] : raw.split('\n'),
    tail: rest.slice(closing.index),
  }
}

/** The line of the frontmatter that carries the key of the horizon. */
function horizonLine(name: string): string {
  return stringifyYaml({ [HORIZON_KEY]: name }, { lineWidth: 0 }).replace(/\n+$/, '')
}

/**
 * Write the horizon of a ticket into its file.
 *
 * The key is replaced when the file carries one, it is removed when the horizon
 * is cleared. The body of the ticket and its other keys stay as they are — the
 * block is written line by line, so a comment, a quoting and a broken block
 * survive the write.
 */
export function setTicketHorizon(content: string, horizon: string | null): string {
  const name = horizon === null ? '' : horizon.trim()
  const block = frontmatterBlock(content)

  if (block === null) {
    // The file carries no frontmatter: a block with the key is written in front of it.
    if (name === '') return content
    return `---\n${horizonLine(name)}\n---\n\n${content.replace(/^\s+/, '')}`.replace(/\n+$/, '\n')
  }

  const carries = block.lines.some((line) => HORIZON_LINE.test(line))
  if (!carries) {
    // The key sits in a block that no line carries — a flow mapping, for example.
    const { fields } = splitFrontmatter(content)
    const field = fields?.find((candidate) => candidate.key === HORIZON_KEY)
    if (field !== undefined) return setFrontmatterField(content, name === '' ? null : name)
  }

  const lines =
    name === ''
      ? block.lines.filter((line) => !HORIZON_LINE.test(line))
      : carries
        ? block.lines.map((line) => (HORIZON_LINE.test(line) ? horizonLine(name) : line))
        : [...block.lines, horizonLine(name)]

  const written = lines.length === 0 ? '' : `${lines.join('\n')}\n`
  return `${block.head}${written}${block.tail}`
}

/**
 * Write the key of the horizon into a frontmatter that carries it in a shape no
 * line matches — a flow mapping, for example. The block is written again from
 * its fields.
 */
function setFrontmatterField(content: string, name: string | null): string {
  const { fields, body } = splitFrontmatter(content)
  if (fields === null) return content

  const all: Record<string, unknown> = {}
  for (const field of fields) {
    if (field.key === HORIZON_KEY) continue
    all[field.key] = field.value
  }
  if (name !== null) all[HORIZON_KEY] = name

  const yaml = stringifyYaml(all, { lineWidth: 0 }).replace(/\n+$/, '')
  return `---\n${yaml}\n---\n\n${body.replace(/^\s+/, '')}`.replace(/\n+$/, '\n')
}

/** A name that is not in the list yet is added at its end. */
export function addHorizon(names: string[], name: string): string[] {
  if (names.includes(name)) return [...names]
  return [...names, name]
}

/** The new name of a horizon takes the place of the old one. */
export function renameHorizon(names: string[], name: string, newName: string): string[] {
  return names.map((entry) => (entry === name ? newName : entry))
}

/** A horizon is removed, the other ones keep their place. */
export function removeHorizon(names: string[], name: string): string[] {
  return names.filter((entry) => entry !== name)
}

/**
 * The place a horizon takes in the order.
 *
 * The index is counted from the top; a horizon that is moved to the same place
 * it already has keeps the order as it is.
 */
export function moveHorizon(names: string[], name: string, index: number): string[] {
  const rest = names.filter((entry) => entry !== name)
  const target = Math.max(0, Math.min(Math.floor(index), rest.length))
  return [...rest.slice(0, target), name, ...rest.slice(target)]
}

/**
 * The place a horizon lands when it is dropped on another one.
 *
 * The rows of the list are read top to bottom: the row lands before the row it
 * was dropped on when the pointer is above its centre, after it otherwise.
 *
 * The rule is pure and free of node imports, so the browser and the tests use
 * the same one — the same standard as the order of the projects, where the
 * helper `landsBefore` of `src/lib/project-order.ts` carries the rule of the
 * grid.
 */
export function landsBeforeInList(pointer: { y: number }, target: { top: number; height: number }): boolean {
  return pointer.y < target.top + target.height / 2
}
