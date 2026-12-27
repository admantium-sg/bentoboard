'use client'

import { useDroppable } from '@dnd-kit/core'
import type { KanbanPhase, KanbanTicket, TicketTask } from '@/lib/types'
import { LANE_FOLDED_WIDTH, LANE_MIN_WIDTH, LANE_WIDTH } from '@/lib/kanban-board'
import { TicketCard } from './TicketCard'

interface ColumnProps {
  phase: KanbanPhase
  config: { label: string; color: string; className: string }
  tickets: KanbanTicket[]
  /** The click of the marker of a task — the board writes the file. */
  onToggleTask?: (ticket: KanbanTicket, task: TicketTask) => void
  /** The cards name their project — the board of a horizon holds the cards of many boards. */
  showProject?: boolean
  /** The lane is folded into a slim bar: its cards are not on the screen. */
  folded?: boolean
  /** The user folds the lane or unfolds it — every lane has its own state. */
  onToggleFold?: () => void
}

export function Column({
  phase,
  config,
  tickets,
  onToggleTask,
  showProject = false,
  folded = false,
  onToggleFold,
}: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: phase,
    data: { type: 'column', phase },
    // A folded lane is not a drop target: a card cannot be dropped into it.
    disabled: folded,
  })

  const isBlocked = phase === 'blocked'
  const isDone = phase === 'done'

  /**
   * The header of an open lane.
   *
   * The label is a heading or a span: a heading cannot sit in a button, and
   * the header of a lane that cannot be folded stays a heading.
   */
  const header = (Label: 'h2' | 'span') => (
    <>
      <div
        className="w-2 h-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      <Label className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
        {config.label}
      </Label>
      <span
        className="ml-auto text-[12px] font-semibold px-2 py-0.5 rounded-md"
        style={{
          backgroundColor: `${config.color}18`,
          color: config.color,
        }}
      >
        {tickets.length}
      </span>
    </>
  )

  // A folded lane is a slim bar with the colour of the phase, the name of the
  // phase written along it and the number of the cards. A click unfolds it.
  if (folded) {
    return (
      <button
        type="button"
        data-lane={phase}
        data-folded="true"
        aria-label={`Unfold the lane ${config.label}`}
        onClick={onToggleFold}
        className="flex flex-col items-center justify-start gap-2 rounded-xl py-2 flex-shrink-0 h-full cursor-pointer"
        style={{
          width: LANE_FOLDED_WIDTH,
          minWidth: LANE_FOLDED_WIDTH,
          maxWidth: LANE_FOLDED_WIDTH,
          flex: '0 0 auto',
          backgroundColor: `${config.color}33`,
          border: `1px solid ${config.color}88`,
          color: config.color,
        }}
      >
        <span
          className="text-[12px] font-semibold"
          style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
        >
          {config.label}
        </span>
        <span className="text-[12px] font-semibold">{tickets.length}</span>
      </button>
    )
  }

  return (
    // The lane has a width of its own: a card of the lane stays readable. The
    // lane does not grow with the window — the rest of the window stays empty
    // instead of stretching a lane.
    <div
      className="flex flex-col h-full"
      data-lane={phase}
      style={{
        width: LANE_WIDTH,
        minWidth: LANE_MIN_WIDTH,
        maxWidth: LANE_WIDTH,
        flex: '0 0 auto',
      }}
    >
      {/* Column Header */}
      {onToggleFold ? (
        <button
          type="button"
          aria-label={`Fold the lane ${config.label}`}
          onClick={onToggleFold}
          className="flex items-center gap-2.5 mb-4 px-1 flex-shrink-0 w-full text-left cursor-pointer"
        >
          {header('span')}
        </button>
      ) : (
        <div className="flex items-center gap-2.5 mb-4 px-1 flex-shrink-0">
          {header('h2')}
        </div>
      )}

      {/* Drop Zone */}
      <div
        ref={setNodeRef}
        className="flex flex-col gap-2.5 flex-1 min-h-0 rounded-2xl p-2.5 transition-colors overflow-y-auto"
        style={{
          backgroundColor: isOver
            ? `${config.color}20`
            : isBlocked
            ? 'rgba(239, 68, 68, 0.05)'
            : `${config.color}08`,
          border: isBlocked
            ? '2px dashed rgba(239, 68, 68, 0.3)'
            : isOver
            ? `2px dashed ${config.color}`
            : '2px solid transparent',
        }}
      >
        {tickets.length === 0 ? (
          <div
            className="flex-1 flex items-center justify-center text-[13px] py-8 rounded-xl"
            style={{
              color: 'var(--text-muted)',
              border: isBlocked ? '2px dashed rgba(239, 68, 68, 0.2)' : undefined,
            }}
          >
            {isBlocked
              ? 'Drop here to block'
              : isDone
              ? 'Completed tickets'
              : 'Nothing here'}
          </div>
        ) : (
          tickets.map((ticket) => (
            <TicketCard key={ticket.id} ticket={ticket} onToggleTask={onToggleTask} showProject={showProject} />
          ))
        )}
      </div>
    </div>
  )
}
