import type { KanbanPhase, KanbanTicket, PhaseHistoryEntry } from './types'
import { PHASES } from './phases'
import { splitFrontmatter } from './frontmatter'


export const WORKING_PHASES: readonly KanbanPhase[] = [
  'backlog',
  'to-do',
  'in-progress',
  'in-review',
  'pull-request',
  'blocked',
]

export const TERMINAL_PHASES: readonly KanbanPhase[] = ['done', 'cancelled']

export const ORDER_GAP_THRESHOLD = 0.001

export const ORDER_METADATA_KEY = 'Order'

const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/

export function isTerminalPhase(phase: KanbanPhase): boolean {
  return TERMINAL_PHASES.includes(phase)
}

export function parseRank(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!NUMBER_PATTERN.test(trimmed)) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

export function metadataRank(ticket: Pick<KanbanTicket, 'metadata'>): number | null {
  const metadata = ticket.metadata ?? {}
  for (const [key, value] of Object.entries(metadata)) {
    if (key.trim().toLowerCase() !== ORDER_METADATA_KEY.toLowerCase()) continue
    const parsed = parseRank(value)
    if (parsed !== null) return parsed
  }
  return null
}

export function effectiveRank(ticket: Pick<KanbanTicket, 'number' | 'metadata'>): number {
  return metadataRank(ticket) ?? ticket.number
}

export function parsePhaseDate(value: string | undefined | null): number {
  const trimmed = (value ?? '').trim()
  if (trimmed === '') return Number.NaN
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return Date.parse(`${trimmed.replace(' ', 'T')}Z`)
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return Date.parse(`${trimmed}Z`)
  }
  return Date.parse(trimmed)
}

export function laneEntryTime(ticket: KanbanTicket): number {
  const entries = (ticket.phaseHistory ?? []).filter((entry) => entry.phase === ticket.phase)
  let newest = Number.NaN
  for (const entry of entries) {
    const value = parsePhaseDate(entry.date)
    if (Number.isNaN(value)) continue
    if (Number.isNaN(newest) || value > newest) newest = value
  }
  return newest
}

export function newestPhaseEntries(ticket: KanbanTicket, count: number): PhaseHistoryEntry[] {
  const entries = (ticket.phaseHistory ?? [])
    .map((entry) => ({ entry, value: parsePhaseDate(entry.date) }))
    .sort((a, b) => {
      if (Number.isNaN(a.value) && Number.isNaN(b.value)) return 0
      if (Number.isNaN(a.value)) return 1
      if (Number.isNaN(b.value)) return -1
      return b.value - a.value
    })
    .map((item) => item.entry)
  return entries.slice(0, Math.max(0, count))
}

export function compareLaneTickets(a: KanbanTicket, b: KanbanTicket): number {
  const terminal = isTerminalPhase(a.phase)
  if (terminal !== isTerminalPhase(b.phase)) {
    return terminal ? 1 : -1
  }
  if (terminal) {
    const aTime = laneEntryTime(a)
    const bTime = laneEntryTime(b)
    const aHasDate = !Number.isNaN(aTime)
    const bHasDate = !Number.isNaN(bTime)
    if (aHasDate !== bHasDate) {
      return aHasDate ? -1 : 1
    }
    if (aHasDate) {
      const diff = bTime - aTime
      if (diff !== 0) return diff
    }
  } else {
    const diff = effectiveRank(b) - effectiveRank(a)
    if (diff !== 0) return diff
  }
  if (a.number !== b.number) return b.number - a.number
  return a.id.localeCompare(b.id)
}

export function sortLaneTickets<T extends KanbanTicket>(tickets: T[]): T[] {
  return [...tickets].sort(compareLaneTickets)
}

export function sortTicketsByLane<T extends KanbanTicket>(tickets: T[]): T[] {
  const lanes = new Map<KanbanPhase, T[]>()
  for (const ticket of tickets) {
    const lane = lanes.get(ticket.phase)
    if (lane) lane.push(ticket)
    else lanes.set(ticket.phase, [ticket])
  }

  const result: T[] = []
  for (const phase of PHASES) {
    const lane = lanes.get(phase)
    if (!lane) continue
    lane.sort(compareLaneTickets)
    result.push(...lane)
  }
  for (const [phase, lane] of lanes) {
    if ((PHASES as readonly KanbanPhase[]).includes(phase)) continue
    lane.sort(compareLaneTickets)
    result.push(...lane)
  }
  return result
}

export function largestLaneRank(lane: KanbanTicket[]): number | null {
  let largest: number | null = null
  for (const ticket of lane) {
    const rank = effectiveRank(ticket)
    if (largest === null || rank > largest) largest = rank
  }
  return largest
}

export function smallestLaneRank(lane: KanbanTicket[]): number | null {
  let smallest: number | null = null
  for (const ticket of lane) {
    const rank = effectiveRank(ticket)
    if (smallest === null || rank < smallest) smallest = rank
  }
  return smallest
}

export function nextLaneRank(lane: KanbanTicket[], fallback: number): number {
  const largest = largestLaneRank(lane)
  return largest === null ? fallback : largest + 1
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return 0
  return Math.max(0, Math.min(Math.floor(index), length))
}

export function orderForIndex(lane: KanbanTicket[], moved: KanbanTicket, index: number): number {
  const rest = lane.filter((ticket) => ticket.id !== moved.id)
  const position = clampIndex(index, rest.length)
  if (rest.length === 0) return moved.number
  if (position === 0) return effectiveRank(rest[0] as KanbanTicket) + 1
  if (position === rest.length) {
    return effectiveRank(rest[rest.length - 1] as KanbanTicket) - 1
  }
  const above = effectiveRank(rest[position - 1] as KanbanTicket)
  const below = effectiveRank(rest[position] as KanbanTicket)
  if (above <= below) return below - 0.5
  return (above + below) / 2
}

export function dropIndexInLane(
  lane: KanbanTicket[],
  movedId: string,
  overTicketId: string,
  below: boolean
): number | null {
  const rest = lane.filter((ticket) => ticket.id !== movedId)
  const overIndex = rest.findIndex((ticket) => ticket.id === overTicketId)
  if (overIndex < 0) return null
  return below ? overIndex + 1 : overIndex
}

export function laneWithCardAt<T extends KanbanTicket>(lane: T[], moved: T, index: number): T[] {
  const rest = lane.filter((ticket) => ticket.id !== moved.id)
  const position = clampIndex(index, rest.length)
  return [...rest.slice(0, position), moved, ...rest.slice(position)]
}

export function neighbourGap(lane: KanbanTicket[], moved: KanbanTicket, index: number, order: number): number {
  const rest = lane.filter((ticket) => ticket.id !== moved.id)
  const position = clampIndex(index, rest.length)
  const gaps: number[] = []
  if (position > 0) gaps.push(effectiveRank(rest[position - 1] as KanbanTicket) - order)
  if (position < rest.length) gaps.push(order - effectiveRank(rest[position] as KanbanTicket))
  if (gaps.length === 0) return Number.POSITIVE_INFINITY
  return Math.min(...gaps)
}

export function normalizeLaneOrder<T extends KanbanTicket>(lane: T[]): Array<{ ticket: T; order: number }> {
  const ordered = [...lane]
  const numbers = ordered.map((ticket) => ticket.number).sort((a, b) => a - b)
  return ordered.map((ticket, index) => ({
    ticket,
    order: numbers[numbers.length - 1 - index] ?? ticket.number,
  }))
}

export function seedLaneOrder<T extends KanbanTicket>(lane: T[]): Array<{ ticket: T; order: number }> {
  return lane.map((ticket) => ({ ticket, order: ticket.number }))
}

export function formatOrder(order: number): string {
  if (!Number.isFinite(order)) return '0'
  return String(Number(order.toFixed(10)))
}

const METADATA_HEADING = /^##\s+metadata\s*$/i
const SECTION_HEADING = /^##\s+/
const ORDER_LINE = /^\s*-\s*order\s*:/i

export const ORDER_FRONTMATTER_KEY = 'order'

const FRONTMATTER_FENCE = /^---[ \t]*\r?\n/
const FRONTMATTER_END = /^---[ \t]*(?:\r?\n|$)/m

function metadataSection(lines: string[]): { heading: number; end: number } | null {
  for (let i = 0; i < lines.length; i++) {
    if (!METADATA_HEADING.test(lines[i]?.trim() ?? '')) continue
    let end = lines.length
    for (let j = i + 1; j < lines.length; j++) {
      if (SECTION_HEADING.test(lines[j] ?? '')) {
        end = j
        break
      }
    }
    return { heading: i, end }
  }
  return null
}

function setOrderInFrontmatter(content: string, order: number): string | null {
  const opening = FRONTMATTER_FENCE.exec(content)
  if (opening === null) return null
  const rest = content.slice(opening[0].length)
  const closing = FRONTMATTER_END.exec(rest)
  if (closing === null) return null

  const raw = rest.slice(0, closing.index).replace(/\r?\n$/, '')
  const lines = raw === '' ? [] : raw.split('\n')
  const value = `${ORDER_FRONTMATTER_KEY}: ${formatOrder(order)}`

  let written = false
  const next = lines.map((line) => {
    if (!/^\s*order\s*:/i.test(line)) return line
    written = true
    return value
  })
  if (!written) next.unshift(value)

  const head = content.slice(0, opening[0].length)
  const tail = rest.slice(closing.index)
  return `${head}${next.join('\n')}\n${tail}`
}

function removeOrderLine(content: string): string {
  const lines = content.split('\n')
  const section = metadataSection(lines)
  if (section === null) return content
  for (let i = section.heading + 1; i < section.end; i++) {
    if (!ORDER_LINE.test(lines[i] ?? '')) continue
    lines.splice(i, 1)
    break
  }
  return lines.join('\n')
}

export function setTicketOrder(content: string, order: number): string {
  const withFrontmatter = setOrderInFrontmatter(content, order)
  if (withFrontmatter !== null) return removeOrderLine(withFrontmatter)
  return removeOrderLine(createFrontmatter(content, order))
}

function createFrontmatter(content: string, order: number): string {
  const block = `---\n${ORDER_FRONTMATTER_KEY}: ${formatOrder(order)}\n---\n`
  const body = content.startsWith('\n') ? content.slice(1) : content
  return `${block}\n${body}`
}

export function orderInContent(content: string): number | null {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return null
  for (const field of fields) {
    if (field.key.trim().toLowerCase() !== ORDER_FRONTMATTER_KEY) continue
    const parsed = parseRank(field.value)
    if (parsed !== null) return parsed
  }
  return null
}
