import type { KanbanPhase, KanbanTicket, PhaseHistoryEntry } from './types'
import { PHASES } from './phases'
import { splitFrontmatter } from './frontmatter'

/**
 * The order of the cards inside a lane.
 *
 * The rule is one line of the `## Metadata` section of the ticket:
 * `- Order: <number>`. A larger number sits higher in the lane. A ticket
 * without that line sorts by its ticket number — the number is a project-wide
 * creation sequence, so it lives in the same numeric space as the rank and
 * the tickets that exist today keep their order without a migration.
 *
 * The two terminal lanes (`done` and `cancelled`) ignore the rank: there the
 * interesting question is *when* a card was finished, so the lane is ordered
 * by the date the card entered it — the newest row of the current phase in
 * the phase history. A card without such a row has no entry date: it goes to
 * the end of the lane, and the ticket number decides among those cards.
 *
 * The module is pure and free of node imports, so the browser and the server
 * use the same rule.
 */

/** The lanes the user arranges by hand. */
export const WORKING_PHASES: readonly KanbanPhase[] = [
  'backlog',
  'to-do',
  'in-progress',
  'in-review',
  'pull-request',
  'blocked',
]

/** The lanes that are ordered by the date the card entered them. */
export const TERMINAL_PHASES: readonly KanbanPhase[] = ['done', 'cancelled']

/**
 * The smallest gap between two neighbours that the app accepts.
 * Below it the ranks of the lane are rewritten as clean numbers.
 */
export const ORDER_GAP_THRESHOLD = 0.001

/**
 * The key of the rank inside the legacy `## Metadata` section.
 *
 * The section is not part of a ticket any more: the frontmatter is the only
 * source of the metadata. The key is read only to take the line of a legacy
 * file away when the rank is written.
 */
export const ORDER_METADATA_KEY = 'Order'

const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/

/** Is the lane one of the two terminal lanes? */
export function isTerminalPhase(phase: KanbanPhase): boolean {
  return TERMINAL_PHASES.includes(phase)
}

/**
 * Read a number out of a string.
 * A value that is not a number gives `null` — a broken rank never breaks the
 * board, it is ignored.
 */
export function parseRank(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!NUMBER_PATTERN.test(trimmed)) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * The rank of a ticket: the `Order` line of its metadata.
 * A ticket without the line — or with a line that is not a number — gives
 * `null`.
 */
export function metadataRank(ticket: Pick<KanbanTicket, 'metadata'>): number | null {
  const metadata = ticket.metadata ?? {}
  for (const [key, value] of Object.entries(metadata)) {
    if (key.trim().toLowerCase() !== ORDER_METADATA_KEY.toLowerCase()) continue
    const parsed = parseRank(value)
    if (parsed !== null) return parsed
  }
  return null
}

/**
 * The key a card is sorted by: the rank if it has one, the ticket number if
 * it has not. Both live in the same numeric space.
 */
export function effectiveRank(ticket: Pick<KanbanTicket, 'number' | 'metadata'>): number {
  return metadataRank(ticket) ?? ticket.number
}

/**
 * Read a phase history date.
 *
 * The board writes the timestamps as `YYYY-MM-DD HH:MM:SS` in UTC, without a
 * marker. Such a string has to be read as UTC — the browser would read it as
 * local time. A value that cannot be read gives `NaN`.
 */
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

/**
 * The moment a card entered its lane: the newest row of the current phase in
 * the phase history. A card without such a row has no entry date — the answer
 * is `NaN`, and the card goes to the end of the lane.
 */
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

/**
 * The newest entries of the phase history, newest first.
 * The order of the rows differs between the files the board writes and the
 * files a hand writes, so the entries are found by their date.
 */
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

/**
 * Compare two cards of the same lane.
 * A larger key sits higher, so the lane is sorted descending. Two cards with
 * the same key are tie-broken by their ticket number and then by their id.
 */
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
      // A card without a row of its own phase has no entry date: it goes to
      // the end of the lane.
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

/** Sort the cards of one lane: the top of the lane first. */
export function sortLaneTickets<T extends KanbanTicket>(tickets: T[]): T[] {
  return [...tickets].sort(compareLaneTickets)
}

/**
 * Sort a list of tickets by lane: the lanes in the order of the board, the
 * cards of a lane in the order of the lane.
 */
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

/** The largest key of a lane, or `null` for an empty lane. */
export function largestLaneRank(lane: KanbanTicket[]): number | null {
  let largest: number | null = null
  for (const ticket of lane) {
    const rank = effectiveRank(ticket)
    if (largest === null || rank > largest) largest = rank
  }
  return largest
}

/** The smallest key of a lane, or `null` for an empty lane. */
export function smallestLaneRank(lane: KanbanTicket[]): number | null {
  let smallest: number | null = null
  for (const ticket of lane) {
    const rank = effectiveRank(ticket)
    if (smallest === null || rank < smallest) smallest = rank
  }
  return smallest
}

/**
 * The rank a new card gets: the largest key of its lane plus one, so the
 * card lands on top of the lane. An empty lane gives the ticket number.
 */
export function nextLaneRank(lane: KanbanTicket[], fallback: number): number {
  const largest = largestLaneRank(lane)
  return largest === null ? fallback : largest + 1
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return 0
  return Math.max(0, Math.min(Math.floor(index), length))
}

/**
 * The rank a card gets when it is dropped at the given index of the lane.
 *
 * The lane is given sorted (the top of the lane first) and holds every card
 * of the lane, the moved card included. The card lands on top of the lane
 * with the largest key plus one, at the bottom with the smallest key minus
 * one and between two cards in the middle between their two keys.
 */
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

/**
 * The index in the lane where a dropped card lands.
 *
 * The lane holds every card of the lane of the project — the cards of the
 * other horizons are in it too. The route of the order counts the index in
 * this lane, so the index is counted here as well: a board that is narrowed
 * by a horizon does not write the ranks of the hidden cards.
 *
 * The index is the place of the card among the lane without the moved card,
 * the same place the route of the order expects. `null` when the card was
 * not dropped on a card of the lane.
 */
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

/**
 * The lane with the moved card put at the given index.
 * The lane keeps its order, the card changes its place.
 */
export function laneWithCardAt<T extends KanbanTicket>(lane: T[], moved: T, index: number): T[] {
  const rest = lane.filter((ticket) => ticket.id !== moved.id)
  const position = clampIndex(index, rest.length)
  return [...rest.slice(0, position), moved, ...rest.slice(position)]
}

/**
 * The smallest distance between the rank of the moved card and its
 * neighbours. A value below the threshold means the ranks of the lane have to
 * be normalized.
 */
export function neighbourGap(lane: KanbanTicket[], moved: KanbanTicket, index: number, order: number): number {
  const rest = lane.filter((ticket) => ticket.id !== moved.id)
  const position = clampIndex(index, rest.length)
  const gaps: number[] = []
  if (position > 0) gaps.push(effectiveRank(rest[position - 1] as KanbanTicket) - order)
  if (position < rest.length) gaps.push(order - effectiveRank(rest[position] as KanbanTicket))
  if (gaps.length === 0) return Number.POSITIVE_INFINITY
  return Math.min(...gaps)
}

/**
 * The clean ranks of a lane.
 *
 * The lane comes in the order it should have — the moved card sits where it
 * was dropped — and keeps that order. The ranks become clean numbers again.
 * The numbers of the lane are handed out in the order of the lane, so the
 * ranks stay in the same scale as the ticket numbers — a ticket that arrives
 * from outside the app sorts by its number and lands where its number
 * belongs.
 */
export function normalizeLaneOrder<T extends KanbanTicket>(lane: T[]): Array<{ ticket: T; order: number }> {
  const ordered = [...lane]
  const numbers = ordered.map((ticket) => ticket.number).sort((a, b) => a - b)
  return ordered.map((ticket, index) => ({
    ticket,
    order: numbers[numbers.length - 1 - index] ?? ticket.number,
  }))
}

/**
 * The clean ranks of a lane for a "reset the order": every card gets its own
 * ticket number back, so the lane is ordered by the numbers again.
 */
export function seedLaneOrder<T extends KanbanTicket>(lane: T[]): Array<{ ticket: T; order: number }> {
  return lane.map((ticket) => ({ ticket, order: ticket.number }))
}

/** Write a rank as a number the user can read and edit. */
export function formatOrder(order: number): string {
  if (!Number.isFinite(order)) return '0'
  return String(Number(order.toFixed(10)))
}

const METADATA_HEADING = /^##\s+metadata\s*$/i
const SECTION_HEADING = /^##\s+/
const ORDER_LINE = /^\s*-\s*order\s*:/i

/**
 * The key of the rank in the frontmatter of a ticket.
 * The key of the section is the same word in the writing of the section —
 * `Order` — the frontmatter writes it lower case, the way the project file
 * writes its `order:`.
 */
export const ORDER_FRONTMATTER_KEY = 'order'

const FRONTMATTER_FENCE = /^---[ \t]*\r?\n/
const FRONTMATTER_END = /^---[ \t]*(?:\r?\n|$)/m

/**
 * The lines of the legacy `## Metadata` section of a file: the heading and the
 * lines up to the next section. A file without the section gives `null`.
 */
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

/**
 * Write the rank into the frontmatter of a ticket.
 *
 * The key is created when it is missing (it goes to the top of the block, the
 * order of the keys is `order`, `priority`, `type`), an existing `order` key
 * is overwritten and never duplicated. The other lines of the block and the
 * body stay as they are — the block is edited, not rewritten.
 *
 * A file without a frontmatter gives `null`.
 */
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

/**
 * Remove the `Order` line of the legacy `## Metadata` section.
 * The rank has one source: the frontmatter.
 */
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

/**
 * Write the rank into the frontmatter of a ticket.
 *
 * The key is created when it is missing (it goes to the top of the block, the
 * order of the keys is `order`, `priority`, `type`), an existing `order` key
 * is overwritten and never duplicated. The other lines of the block and the
 * body stay as they are — the block is edited, not rewritten.
 *
 * A file without a frontmatter gets one: the block is created in front of the
 * title. The rank has one source, the frontmatter — the `Order` line of a
 * legacy `## Metadata` section goes away with the write.
 */
export function setTicketOrder(content: string, order: number): string {
  const withFrontmatter = setOrderInFrontmatter(content, order)
  if (withFrontmatter !== null) return removeOrderLine(withFrontmatter)
  return removeOrderLine(createFrontmatter(content, order))
}

/**
 * Create the frontmatter of a ticket that has none: the block stands in front
 * of the title and carries the rank.
 */
function createFrontmatter(content: string, order: number): string {
  const block = `---\n${ORDER_FRONTMATTER_KEY}: ${formatOrder(order)}\n---\n`
  const body = content.startsWith('\n') ? content.slice(1) : content
  return `${block}\n${body}`
}

/**
 * The rank a ticket file carries, read from its markdown.
 *
 * The frontmatter is the only source: a file without a frontmatter (or with a
 * broken one) gives `null`.
 */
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
