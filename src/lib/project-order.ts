import { stringify as stringifyYaml } from 'yaml'

import { parseRank } from './kanban-order'
import { splitFrontmatter } from './frontmatter'


export const ORDER_KEY = 'order'

export const ORDER_GAP_THRESHOLD = 0.001

export interface OrderableProject {
  slug: string
  order?: number | string | null
}

export function projectOrder(project: Pick<OrderableProject, 'order'>): number | null {
  return parseRank(project.order ?? null)
}

function bySlug(a: OrderableProject, b: OrderableProject): number {
  return a.slug.localeCompare(b.slug)
}

export function effectiveOrderKeys(projects: OrderableProject[]): Map<string, number> {
  const keys = new Map<string, number>()
  const unordered = projects.filter((project) => projectOrder(project) === null).sort(bySlug)
  unordered.forEach((project, index) => keys.set(project.slug, -(index + 1)))
  for (const project of projects) {
    const order = projectOrder(project)
    if (order !== null) keys.set(project.slug, order)
  }
  return keys
}

export function effectiveOrderKey(projects: OrderableProject[], slug: string): number {
  return effectiveOrderKeys(projects).get(slug) ?? 0
}

export function sortProjectsByOrder<T extends OrderableProject>(projects: T[]): T[] {
  const keys = effectiveOrderKeys(projects)
  return [...projects].sort((a, b) => {
    const diff = (keys.get(b.slug) ?? 0) - (keys.get(a.slug) ?? 0)
    if (diff !== 0) return diff
    return bySlug(a, b)
  })
}

function withoutMoved<T extends OrderableProject>(list: T[], moved: T): T[] {
  return list.filter((project) => project.slug !== moved.slug)
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return 0
  return Math.max(0, Math.min(Math.floor(index), length))
}

export interface CardRect {
  left: number
  top: number
  width: number
  height: number
}

export function landsBefore(pointer: { x: number; y: number }, target: CardRect): boolean {
  if (pointer.x < target.left + target.width / 2) return true
  return pointer.y < target.top + target.height / 2
}

export function orderForIndex<T extends OrderableProject>(list: T[], moved: T, index: number): number {
  const rest = withoutMoved(list, moved)
  const position = clampIndex(index, rest.length)
  if (rest.length === 0) return 1

  const keys = effectiveOrderKeys(rest)
  if (position === 0) return (keys.get(rest[0]?.slug ?? '') ?? 0) + 1
  if (position === rest.length) {
    const last = rest[rest.length - 1]
    return (keys.get(last?.slug ?? '') ?? 0) - 1
  }
  const above = keys.get(rest[position - 1]?.slug ?? '') ?? 0
  const below = keys.get(rest[position]?.slug ?? '') ?? 0
  if (above <= below) return below - 0.5
  return (above + below) / 2
}

export function neighbourGap<T extends OrderableProject>(
  list: T[],
  moved: T,
  index: number,
  order: number
): number {
  const rest = withoutMoved(list, moved)
  const position = clampIndex(index, rest.length)
  const keys = effectiveOrderKeys(rest)
  const gaps: number[] = []
  if (position > 0) gaps.push((keys.get(rest[position - 1]?.slug ?? '') ?? 0) - order)
  if (position < rest.length) gaps.push(order - (keys.get(rest[position]?.slug ?? '') ?? 0))
  if (gaps.length === 0) return Number.POSITIVE_INFINITY
  return Math.min(...gaps)
}

export function normalizeProjectOrder<T extends OrderableProject>(
  list: T[]
): Array<{ project: T; order: number }> {
  return list.map((project, index) => ({ project, order: list.length - index }))
}

export function nextProjectOrder<T extends OrderableProject>(list: T[]): number {
  const keys = effectiveOrderKeys(list)
  let smallest: number | null = null
  for (const key of keys.values()) {
    if (smallest === null || key < smallest) smallest = key
  }
  return smallest === null ? 1 : smallest - 1
}

export function setOrderInFrontmatter(content: string, order: number): string {
  const { fields, body, raw, error } = splitFrontmatter(content)
  const value = Number.isFinite(order) ? Number(order) : 0

  if (fields === null && error !== null && raw !== null) {
    const lines = raw.split('\n').filter((line) => !new RegExp(`^\\s*${ORDER_KEY}\\s*:`, 'i').test(line))
    lines.push(`${ORDER_KEY}: ${value}`)
    return `---\n${lines.join('\n')}\n---\n\n${body.replace(/^\s+/, '')}`.replace(/\n+$/, '\n')
  }

  const all: Record<string, unknown> = {}
  let written = false
  for (const field of fields ?? []) {
    if (field.key.trim().toLowerCase() === ORDER_KEY) {
      if (written) continue
      all[field.key] = value
      written = true
      continue
    }
    all[field.key] = field.value
  }
  if (!written) all[ORDER_KEY] = value

  const yaml = stringifyYaml(all, { lineWidth: 0 }).replace(/\n+$/, '')
  const trimmedBody = body.replace(/^\s+/, '')
  return `---\n${yaml}\n---\n\n${trimmedBody}`.replace(/\n+$/, '\n')
}

export function orderInContent(content: string): number | null {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return null
  for (const field of fields) {
    if (field.key.trim().toLowerCase() !== ORDER_KEY) continue
    return parseRank(field.value)
  }
  return null
}
