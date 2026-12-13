import { stringify as stringifyYaml } from 'yaml'

import { parseRank } from './kanban-order'
import { splitFrontmatter } from './frontmatter'

/**
 * The order of the projects on the overview.
 *
 * The order lives in the frontmatter of `projects/<slug>/project.md` as
 * `order: <number>`. The direction is the one of the lanes of a board: the
 * larger number sits higher, the higher is the earlier in the reading order
 * of the grid (left to right, top to bottom).
 *
 * A project without an order (or with a broken one) keeps its place behind
 * the projects that have one: its key is derived from its place among the
 * projects without an order — the alphabetically first gets `-1`, the next
 * `-2`. A broken order never breaks the overview, and two projects with the
 * same order are tie-broken by the slug.
 *
 * The module is pure and free of node imports, so the browser and the server
 * use the same rule.
 */

/** The key of the order in the frontmatter of the project file. */
export const ORDER_KEY = 'order'

/**
 * The smallest gap between two neighbours that the app accepts.
 * Below it the orders of the list are rewritten as clean numbers.
 */
export const ORDER_GAP_THRESHOLD = 0.001

/** A project that can be ordered. */
export interface OrderableProject {
  /** The slug of the project — it identifies the project in the list. */
  slug: string
  /** The order out of the frontmatter, null when the project has none. */
  order?: number | string | null
}

/**
 * The order of a project.
 * A value that is not a number gives `null` — a broken order never breaks the
 * overview, it falls back to the derived key.
 */
export function projectOrder(project: Pick<OrderableProject, 'order'>): number | null {
  return parseRank(project.order ?? null)
}

function bySlug(a: OrderableProject, b: OrderableProject): number {
  return a.slug.localeCompare(b.slug)
}

/**
 * The effective key of every project of a list.
 *
 * A project with an order keeps that number, a project without one gets the
 * derived key — its place among the projects without an order, counted from
 * the alphabetically first one.
 */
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

/** The effective key of one project of a list. */
export function effectiveOrderKey(projects: OrderableProject[], slug: string): number {
  return effectiveOrderKeys(projects).get(slug) ?? 0
}

/**
 * Sort the projects by their effective key: the larger key sits higher, so the
 * list is sorted descending. Two projects with the same key are tie-broken by
 * the slug.
 */
export function sortProjectsByOrder<T extends OrderableProject>(projects: T[]): T[] {
  const keys = effectiveOrderKeys(projects)
  return [...projects].sort((a, b) => {
    const diff = (keys.get(b.slug) ?? 0) - (keys.get(a.slug) ?? 0)
    if (diff !== 0) return diff
    return bySlug(a, b)
  })
}

/** The list without the moved project. */
function withoutMoved<T extends OrderableProject>(list: T[], moved: T): T[] {
  return list.filter((project) => project.slug !== moved.slug)
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return 0
  return Math.max(0, Math.min(Math.floor(index), length))
}

/** A card of the grid, as a rectangle on the screen. */
export interface CardRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Does the dragged card land before the card it was dropped on?
 *
 * The grid is read left to right and top to bottom: the card lands before the
 * target when the pointer is in the left half of it or above its centre, after
 * the target otherwise.
 */
export function landsBefore(pointer: { x: number; y: number }, target: CardRect): boolean {
  if (pointer.x < target.left + target.width / 2) return true
  return pointer.y < target.top + target.height / 2
}

/**
 * The order a project gets when it is dropped at the given index of the list.
 *
 * The list is given sorted (the first project of the list comes first) and
 * holds every project, the moved one included. The project lands at the top of
 * the list with the largest key plus one, at the bottom with the smallest key
 * minus one and between two projects in the middle between their two keys.
 *
 * The keys of the neighbours are the ones of the list without the moved
 * project: a project that carries an order is not one of the projects without
 * an order any more, so the derived keys of the others shift by one.
 */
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

/**
 * The smallest distance between the order of the moved project and its
 * neighbours. A value below the threshold means the orders of the list have to
 * be normalized.
 */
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

/**
 * The clean orders of a list.
 *
 * The list comes in the order it should have and keeps that order. The orders
 * become clean numbers again: the first project of the list gets the largest
 * number, the last one the smallest.
 */
export function normalizeProjectOrder<T extends OrderableProject>(
  list: T[]
): Array<{ project: T; order: number }> {
  return list.map((project, index) => ({ project, order: list.length - index }))
}

/**
 * The order a new project gets: the smallest key of the list minus one, so the
 * project lands at the end of the list.
 */
export function nextProjectOrder<T extends OrderableProject>(list: T[]): number {
  const keys = effectiveOrderKeys(list)
  let smallest: number | null = null
  for (const key of keys.values()) {
    if (smallest === null || key < smallest) smallest = key
  }
  return smallest === null ? 1 : smallest - 1
}

/**
 * Write the order into the frontmatter of a project file.
 *
 * The key is created when it is missing, an existing `order` key is
 * overwritten (never duplicated) and the other keys of the frontmatter and the
 * body are kept.
 */
export function setOrderInFrontmatter(content: string, order: number): string {
  const { fields, body, raw, error } = splitFrontmatter(content)
  const value = Number.isFinite(order) ? Number(order) : 0

  if (fields === null && error !== null && raw !== null) {
    // The frontmatter cannot be read: it is kept as it is and the order is
    // added as a line of the raw block.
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

/**
 * The order a project file carries, read from its frontmatter.
 * A file without the key — or with a value that is not a number — gives
 * `null`.
 */
export function orderInContent(content: string): number | null {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return null
  for (const field of fields) {
    if (field.key.trim().toLowerCase() !== ORDER_KEY) continue
    return parseRank(field.value)
  }
  return null
}
