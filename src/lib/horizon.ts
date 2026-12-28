import { stringify as stringifyYaml } from 'yaml'

import {
  frontmatterBlock,
  setFrontmatterValue,
  splitFrontmatter,
  type FrontmatterBlock,
  type FrontmatterField,
} from './frontmatter'


export const HORIZON_KEY = 'horizon'

export const HORIZONS_KEY = 'horizons'

export const HORIZON_PILL_LENGTH = 10

export function horizonPillText(name: string): string {
  return name.length <= HORIZON_PILL_LENGTH
    ? name
    : `${name.slice(0, HORIZON_PILL_LENGTH - 1)}>`
}

export class HorizonRegistryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HorizonRegistryError'
  }
}

export const PRESET_HORIZONS = ['week', 'month', 'future'] as const

const NAME_PATTERN = /^[A-Za-z0-9_-]{1,40}$/

export function isValidHorizonName(name: unknown): name is string {
  return typeof name === 'string' && NAME_PATTERN.test(name)
}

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

const DEFAULT_BODY = `# Horizons

The horizons of the workspace. The position of a name in the list is its order.
`

export function horizonsFileContent(names: string[], existing?: string): string {
  const fallback = existing ?? ''
  const reason = registryError(fallback)
  if (reason !== null) throw new HorizonRegistryError(reason)

  const block = frontmatterBlock(fallback)
  if (block === null) {
    const body = fallback.trim() === '' ? DEFAULT_BODY : fallback
    const yaml = stringifyYaml({ [HORIZONS_KEY]: names }, { lineWidth: 0 }).replace(/\n+$/, '')
    return `---\n${yaml}\n---\n\n${body.replace(/^\s+/, '')}`.replace(/\n+$/, '\n')
  }

  const lines = block.lines
  const index = lines.findIndex((line) => HORIZONS_LINE.test(line))
  if (index === -1) {
    return setFrontmatterValue(fallback, HORIZONS_KEY, names)
  }

  let end = index + 1
  while (end < lines.length && /^[ \t]+\S/.test(lines[end])) end++

  const next = [...lines.slice(0, index), ...horizonsLines(names), ...lines.slice(end)]
  return `${block.head}${next.join('\n')}\n${block.tail}`
}

export function registryError(content: string): string | null {
  if (content.trim() === '') return null
  const { fields, error } = splitFrontmatter(content)
  if (fields !== null) return null
  if (frontmatterBlock(content) === null) return null
  return error ?? 'The frontmatter of the registry is not valid YAML'
}

function horizonsLines(names: string[]): string[] {
  const yaml = stringifyYaml({ [HORIZONS_KEY]: names }, { lineWidth: 0 }).replace(/\n+$/, '')
  return yaml.split('\n')
}

function horizonField(fields: FrontmatterField[]): FrontmatterField | undefined {
  return fields.find((candidate) => candidate.key.trim().toLowerCase() === HORIZON_KEY)
}

export function ticketHorizon(content: string): string | null {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return null

  const field = horizonField(fields)
  if (field === undefined) return null
  if (typeof field.value !== 'string') return null

  const name = field.value.trim()
  return name === '' ? null : name
}

const HORIZON_LINE = /^horizon[ \t]*:/i

const HORIZONS_LINE = /^horizons[ \t]*:/

function horizonLine(name: string, old?: string): string {
  const line = stringifyYaml({ [HORIZON_KEY]: name }, { lineWidth: 0 }).replace(/\n+$/, '')
  const comment = old === undefined ? '' : (old.match(/^(horizon[ \t]*:[ \t]*[^#]*?)([ \t]+#.*)$/i)?.[2] ?? '')
  return `${line}${comment}`
}

export function setTicketHorizon(content: string, horizon: string | null): string {
  const name = horizon === null ? '' : horizon.trim()
  const block = frontmatterBlock(content)

  if (block === null) {
    if (name === '') return content
    return `---\n${horizonLine(name)}\n---\n\n${content.replace(/^\s+/, '')}`.replace(/\n+$/, '\n')
  }

  const carries = block.lines.some((line) => HORIZON_LINE.test(line))
  if (!carries) {
    const { fields } = splitFrontmatter(content)
    const field = fields === null ? undefined : horizonField(fields)
    if (field !== undefined) {
      const withoutOld = setFrontmatterValue(content, field.key, null)
      return setFrontmatterField(withoutOld, name === '' ? null : name)
    }
    if (name === '') {
      return content
    }

    const appended = blockWithKey(block, name)
    if (carriesKey(appended, name)) return appended
    try {
      const document = setFrontmatterValue(content, HORIZON_KEY, name)
      if (carriesKey(document, name)) return document
    } catch {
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

function blockWithKey(block: FrontmatterBlock, name: string): string {
  const lines = [...block.lines, horizonLine(name)]
  return `${block.head}${lines.join('\n')}\n${block.tail}`
}

function carriesKey(content: string, name: string): boolean {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return false
  const field = horizonField(fields)
  return field !== undefined && field.value === name
}

function setFrontmatterField(content: string, name: string | null): string {
  return setFrontmatterValue(content, HORIZON_KEY, name)
}

export function addHorizon(names: string[], name: string): string[] {
  if (names.includes(name)) return [...names]
  return [...names, name]
}

export function renameHorizon(names: string[], name: string, newName: string): string[] {
  return names.map((entry) => (entry === name ? newName : entry))
}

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

export function removeHorizon(names: string[], name: string): string[] {
  return names.filter((entry) => entry !== name)
}

export function moveHorizon(names: string[], name: string, index: number): string[] {
  const rest = names.filter((entry) => entry !== name)
  const target = Math.max(0, Math.min(Math.floor(index), rest.length))
  return [...rest.slice(0, target), name, ...rest.slice(target)]
}

export function landsBeforeInList(pointer: { y: number }, target: { top: number; height: number }): boolean {
  return pointer.y < target.top + target.height / 2
}
