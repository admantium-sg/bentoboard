import type { KanbanTicket, KanbanCardSize, PhaseHistoryEntry } from './types'

/**
 * The sizes of a card on the board, in the order of the selector.
 *
 * `compact` is the default: the card shows the heading, a short description,
 * the task status, the newest phase entry and the two pills.
 */
export const KANBAN_CARD_SIZES: ReadonlyArray<{ value: KanbanCardSize; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'ultra-slim', label: 'Ultra slim' },
  { value: 'full', label: 'Full' },
]

/** The size of a card when nothing was chosen. */
export const DEFAULT_KANBAN_CARD_SIZE: KanbanCardSize = 'compact'

/** The label of a size, for the selector and for the tests. */
export function kanbanCardSizeLabel(size: KanbanCardSize): string {
  return KANBAN_CARD_SIZES.find((entry) => entry.value === size)?.label ?? size
}

/**
 * The moment of a phase history entry, in milliseconds.
 *
 * The board writes the timestamps as `YYYY-MM-DD HH:MM:SS` in UTC, so the
 * value is read as UTC. A value that cannot be read gives `NaN` — the
 * comparison in `newestPhaseEntry` skips it.
 */
function phaseDateValue(value: string): number {
  const trimmed = value.trim()
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed
  return new Date(iso).getTime()
}

/** The day of a timestamp, in the `YYYY-MM-DD` form. */
function dayOf(value: string): string {
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/)
  return match ? match[1] : value.trim()
}

/**
 * The creation date of a ticket.
 *
 * The ticket model has no `created` field. The phase history carries it: the
 * oldest entry is the `backlog` entry, the moment the ticket came into
 * existence. The order of the entries is not the same in every file — the
 * board writes the newest entry at the top, a hand-written file lists the
 * oldest first — so the entry is found by its date and not by its position.
 *
 * A ticket without a phase history falls back to `modifiedAt`.
 */
export function creationDate(ticket: KanbanTicket): { date: string; title: string } | null {
  const entries = ticket.phaseHistory ?? []
  const dated = entries.filter((entry) => !Number.isNaN(phaseDateValue(entry.date)))
  const oldest = dated.reduce<PhaseHistoryEntry | null>(
    (oldestSoFar, entry) =>
      oldestSoFar === null || phaseDateValue(entry.date) < phaseDateValue(oldestSoFar.date)
        ? entry
        : oldestSoFar,
    null
  )

  if (oldest) return { date: dayOf(oldest.date), title: oldest.date }
  if (ticket.modifiedAt) return { date: dayOf(ticket.modifiedAt), title: ticket.modifiedAt }
  return null
}

/**
 * The newest entry of the phase history.
 *
 * Like `creationDate`, the entry is found by its date: the board writes the
 * newest entry at the top of the table, a hand-written file at the bottom.
 */
export function newestPhaseEntry(ticket: KanbanTicket): PhaseHistoryEntry | null {
  const entries = ticket.phaseHistory ?? []
  const dated = entries.filter((entry) => !Number.isNaN(phaseDateValue(entry.date)))
  if (dated.length === 0) return null
  return dated.reduce((newestSoFar, entry) =>
    phaseDateValue(entry.date) > phaseDateValue(newestSoFar.date) ? entry : newestSoFar
  )
}
