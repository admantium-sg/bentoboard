import { stringify as stringifyYaml } from 'yaml'

import {
  frontmatterBlock,
  setFrontmatterValue,
  splitFrontmatter,
  type FrontmatterBlock,
  type FrontmatterField,
} from './frontmatter'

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

/** The number of characters of the name of a horizon that a pill of a card holds. */
export const HORIZON_PILL_LENGTH = 10

/**
 * The name of a horizon as it stands on the pill of a card.
 *
 * A name of ten characters stands as it is. A longer name is cut to nine
 * characters and ends with `>` — the full name is in the tooltip of the pill.
 */
export function horizonPillText(name: string): string {
  return name.length <= HORIZON_PILL_LENGTH
    ? name
    : `${name.slice(0, HORIZON_PILL_LENGTH - 1)}>`
}

/** The registry of the horizons cannot be read, so it cannot be written. */
export class HorizonRegistryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HorizonRegistryError'
  }
}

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
 * is written. The block is written line by line, so the other keys of the
 * registry and a comment survive the write.
 *
 * A registry whose frontmatter cannot be read is never written: the write
 * would throw the names of the user away.
 */
export function horizonsFileContent(names: string[], existing?: string): string {
  const fallback = existing ?? ''
  const reason = registryError(fallback)
  if (reason !== null) throw new HorizonRegistryError(reason)

  const block = frontmatterBlock(fallback)
  if (block === null) {
    // The registry does not exist yet: it is written with the default body.
    const body = fallback.trim() === '' ? DEFAULT_BODY : fallback
    const yaml = stringifyYaml({ [HORIZONS_KEY]: names }, { lineWidth: 0 }).replace(/\n+$/, '')
    return `---\n${yaml}\n---\n\n${body.replace(/^\s+/, '')}`.replace(/\n+$/, '\n')
  }

  const lines = block.lines
  const index = lines.findIndex((line) => HORIZONS_LINE.test(line))
  if (index === -1) {
    // The key is not in the block as a line of its own — it stands in a flow
    // mapping, for example. The block is written as a YAML document, so the
    // shape of the block stays as it is.
    return setFrontmatterValue(fallback, HORIZONS_KEY, names)
  }

  // The value of the key spans the rest of its line and the indented lines
  // behind it — the list of the names.
  let end = index + 1
  while (end < lines.length && /^[ \t]+\S/.test(lines[end])) end++

  const next = [...lines.slice(0, index), ...horizonsLines(names), ...lines.slice(end)]
  return `${block.head}${next.join('\n')}\n${block.tail}`
}

/**
 * The reason why the registry of the horizons cannot be read, null when it can.
 *
 * A file without a frontmatter holds no registry yet — that is not an error.
 */
export function registryError(content: string): string | null {
  if (content.trim() === '') return null
  const { fields, error } = splitFrontmatter(content)
  if (fields !== null) return null
  if (frontmatterBlock(content) === null) return null
  return error ?? 'The frontmatter of the registry is not valid YAML'
}

/** The lines of the frontmatter that carry the list of the names. */
function horizonsLines(names: string[]): string[] {
  const yaml = stringifyYaml({ [HORIZONS_KEY]: names }, { lineWidth: 0 }).replace(/\n+$/, '')
  return yaml.split('\n')
}

/**
 * The field of the frontmatter that carries the horizon.
 *
 * The key is read whatever the case it is written in — `Horizon` names the
 * same horizon as `horizon`. The reader of the horizon of a ticket is the
 * only place that decides this, so the members of a horizon and the cards of
 * a board agree on the horizon of a ticket.
 */
function horizonField(fields: FrontmatterField[]): FrontmatterField | undefined {
  return fields.find((candidate) => candidate.key.trim().toLowerCase() === HORIZON_KEY)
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

  const field = horizonField(fields)
  if (field === undefined) return null
  if (typeof field.value !== 'string') return null

  const name = field.value.trim()
  return name === '' ? null : name
}

/**
 * A line of the frontmatter that carries the key of the horizon.
 *
 * The case of the key does not matter — a line with `Horizon:` is the line of
 * the horizon, so a write replaces it instead of adding a second key.
 */
const HORIZON_LINE = /^horizon[ \t]*:/i

/** A line of the frontmatter that carries the list of the names of the horizons. */
const HORIZONS_LINE = /^horizons[ \t]*:/

/** The line of the frontmatter that carries the key of the horizon. */
function horizonLine(name: string, old?: string): string {
  const line = stringifyYaml({ [HORIZON_KEY]: name }, { lineWidth: 0 }).replace(/\n+$/, '')
  // A comment behind the key survives the write.
  const comment = old === undefined ? '' : (old.match(/^(horizon[ \t]*:[ \t]*[^#]*?)([ \t]+#.*)$/i)?.[2] ?? '')
  return `${line}${comment}`
}

/**
 * Write the horizon of a ticket into its file.
 *
 * The key is replaced when the file carries one, it is removed when the horizon
 * is cleared. The body of the ticket and its other keys stay as they are — the
 * block is written line by line, so a comment, a quoting and a broken block
 * survive the write.
 *
 * A block that no line carries the key in — a flow mapping, for example — is
 * written as a YAML document, so the block stays valid YAML and the other keys
 * keep their place.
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
    const field = fields === null ? undefined : horizonField(fields)
    if (field !== undefined) {
      // The key is written in another case — it is taken away and the key of
      // the horizon is written, so the file carries one key.
      const withoutOld = setFrontmatterValue(content, field.key, null)
      return setFrontmatterField(withoutOld, name === '' ? null : name)
    }
    if (name === '') {
      // The key is nowhere in the block: there is nothing to remove.
      return content
    }

    // The key is missing and no line carries it. The key is written as a line
    // of the block, as long as the block takes it — a broken block keeps its
    // lines that way. A block that does not take the line — a flow mapping, for
    // example — is written as a YAML document, so the block stays valid YAML
    // and the other keys keep their place.
    const appended = blockWithKey(block, name)
    if (carriesKey(appended, name)) return appended
    try {
      const document = setFrontmatterValue(content, HORIZON_KEY, name)
      if (carriesKey(document, name)) return document
    } catch {
      // The block is no map: the line keeps the block readable.
    }
    return appended
  }

  const lines =
    name === ''
      ? block.lines.filter((line) => !HORIZON_LINE.test(line))
      : block.lines.map((line) => (HORIZON_LINE.test(line) ? horizonLine(name, line) : line))

  const written = lines.length === 0 ? '' : `${lines.join('\n')}\n`
  return `${block.head}${written}${block.tail}`
}

/** The block of the frontmatter with the key of the horizon appended to it. */
function blockWithKey(block: FrontmatterBlock, name: string): string {
  const lines = [...block.lines, horizonLine(name)]
  return `${block.head}${lines.join('\n')}\n${block.tail}`
}

/** Whether the content carries the key of the horizon with the given name. */
function carriesKey(content: string, name: string): boolean {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return false
  const field = horizonField(fields)
  return field !== undefined && field.value === name
}

/**
 * Write the key of the horizon into a frontmatter that carries it in a shape no
 * line matches — a flow mapping, for example. The block is read as a YAML
 * document and written again from it, so the comments and the quoting of the
 * other keys survive the write.
 */
function setFrontmatterField(content: string, name: string | null): string {
  return setFrontmatterValue(content, HORIZON_KEY, name)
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

/**
 * The names of the registry while a horizon is renamed.
 *
 * The new name takes the place of the old one and the old one stands behind
 * it: the registry of the end is this list without the old name, and in the
 * meantime a ticket that names the old horizon stays inside the registry while
 * a ticket that already names the new horizon finds it there too. No ticket
 * names a horizon that the registry does not carry.
 */
export function renameHorizonWithBoth(names: string[], name: string, newName: string): string[] {
  const result: string[] = []
  for (const entry of names) {
    if (entry === name) {
      result.push(newName, name)
      continue
    }
    result.push(entry)
  }
  return result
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
