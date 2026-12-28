'use client'

import { useDroppable } from '@dnd-kit/core'
import { ChevronLeft } from 'lucide-react'
import type { KanbanPhase, KanbanTicket, TicketTask } from '@/lib/types'
import { LANE_FOLDED_WIDTH, LANE_MIN_WIDTH, LANE_WIDTH } from '@/lib/kanban-board'
import { TicketCard } from './TicketCard'

interface ColumnProps {
  phase: KanbanPhase
  config: { label: string; color: string; className: string }
  tickets: KanbanTicket[]
  onToggleTask?: (ticket: KanbanTicket, task: TicketTask) => void
  showProject?: boolean
  folded?: boolean
  onToggleFold?: () => void
}

function cardCount(count: number): string {
  return `${count} card${count === 1 ? '' : 's'}`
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
    disabled: folded,
  })

  const { setNodeRef: setFoldRef } = useDroppable({
    id: `folded:${phase}`,
    data: { type: 'folded', phase },
    disabled: !folded,
  })

  const isBlocked = phase === 'blocked'
  const isDone = phase === 'done'

  const header = (
    <>
      <div
        className="w-2 h-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
        {config.label}
      </h2>
      <span
        className="ml-auto text-[12px] font-semibold px-2 py-0.5 rounded-md"
        style={{
          backgroundColor: `${config.color}18`,
          color: 'var(--text-primary)',
        }}
      >
        {tickets.length}
      </span>
    </>
  )

  if (folded) {
    return (
      <button
        type="button"
        ref={setFoldRef}
        data-lane={phase}
        data-folded="true"
        aria-label={`Unfold the lane ${config.label}, ${cardCount(tickets.length)}`}
        onClick={onToggleFold}
        className="flex flex-col items-center justify-start gap-2 rounded-xl py-2 flex-shrink-0 h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 enabled:hover:bg-[var(--glass-bg-hover)]"
        style={{
          width: LANE_FOLDED_WIDTH,
          minWidth: LANE_FOLDED_WIDTH,
          maxWidth: LANE_FOLDED_WIDTH,
          flex: '0 0 auto',
          backgroundColor: `${config.color}33`,
          border: `1px solid ${config.color}88`,
          color: 'var(--text-primary)',
        }}
      >
        <span
          className="text-[12px] font-semibold"
          style={{ writingMode: 'vertical-rl', textOrientation: 'mixed', color: 'var(--text-primary)' }}
        >
          {config.label}
        </span>
        <span className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          {tickets.length}
        </span>
      </button>
    )
  }

  return (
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
      <div className="flex items-center gap-2.5 mb-4 px-1 flex-shrink-0">
        {header}
        {onToggleFold ? (
          <button
            type="button"
            aria-label={`Fold the lane ${config.label}, ${cardCount(tickets.length)}`}
            title={`Fold the lane ${config.label}`}
            onClick={onToggleFold}
            className="inline-flex items-center justify-center w-6 h-6 rounded-lg transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 enabled:hover:bg-[var(--glass-bg-hover)]"
            style={{
              color: 'var(--text-secondary)',
              background: 'var(--glass-bg)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <ChevronLeft size={14} />
          </button>
        ) : null}
      </div>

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
