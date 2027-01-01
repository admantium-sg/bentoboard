import type {
  KanbanTicket,
  KanbanCardSize,
  PhaseHistoryEntry,
  TicketTask,
  AcceptanceCriterion,
} from './types'

export const KANBAN_CARD_SIZES: ReadonlyArray<{ value: KanbanCardSize; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'ultra-slim', label: 'Ultra slim' },
  { value: 'full', label: 'Full' },
]

export const DEFAULT_KANBAN_CARD_SIZE: KanbanCardSize = 'compact'

export function kanbanCardSizeLabel(size: KanbanCardSize): string {
  return KANBAN_CARD_SIZES.find((entry) => entry.value === size)?.label ?? size
}

function phaseDateValue(value: string): number {
  const trimmed = value.trim()
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed
  return new Date(iso).getTime()
}

function dayOf(value: string): string {
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/)
  return match ? match[1] : value.trim()
}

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

export function cardHorizonName(ticket: Pick<KanbanTicket, 'horizon' | 'metadata'>): string | null {
  const named = ticket.horizon
  if (typeof named === 'string' && named.trim() !== '') return named
  const entry = Object.entries(ticket.metadata ?? {}).find(
    ([key]) => key.trim().toLowerCase() === 'horizon'
  )
  const value = entry?.[1]
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

export function cardTaskOrder(tasks: TicketTask[]): TicketTask[] {
  return [...tasks.filter((task) => !task.checked), ...tasks.filter((task) => task.checked)]
}

export function cardCriteriaOrder(criteria: AcceptanceCriterion[]): AcceptanceCriterion[] {
  return [
    ...criteria.filter((criterion) => !criterion.checked),
    ...criteria.filter((criterion) => criterion.checked),
  ]
}

export function newestPhaseEntry(ticket: KanbanTicket): PhaseHistoryEntry | null {
  const entries = ticket.phaseHistory ?? []
  const dated = entries.filter((entry) => !Number.isNaN(phaseDateValue(entry.date)))
  if (dated.length === 0) return null
  return dated.reduce((newestSoFar, entry) =>
    phaseDateValue(entry.date) > phaseDateValue(newestSoFar.date) ? entry : newestSoFar
  )
}
