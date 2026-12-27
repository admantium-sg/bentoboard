'use client'

import { useDraggable, useDroppable } from '@dnd-kit/core'
import Link from 'next/link'
import type { KanbanTicket } from '@/lib/types'
import { GripVertical } from 'lucide-react'
import { useBentoStore } from '@/lib/store'
import { creationDate, newestPhaseEntry, cardTaskOrder, cardCriteriaOrder } from '@/lib/kanban-card'
import { newestPhaseEntries } from '@/lib/kanban-order'
import { horizonPillText } from '@/lib/horizon'
import type { TicketTask } from '@/lib/types'

interface TicketCardProps {
  ticket: KanbanTicket
  /** The click of the marker of a task — the board writes the file. */
  onToggleTask?: (ticket: KanbanTicket, task: TicketTask) => void
  /** The card names its project — the board of a horizon holds the cards of many boards. */
  showProject?: boolean
}

/**
 * The marker of a task on the card.
 *
 * Without a click it is a picture: the green `✓` or the grey `○`. With a
 * click it is a control: it carries the state of the task, it has an
 * accessible name, it works with the mouse and with the keyboard, and a click
 * flips the task in the file of the ticket. The body of the card is a link, so
 * the click of the marker stops before the link and before the drag.
 */
function TaskMarker({ task, onToggle }: { task: TicketTask; onToggle?: () => void }) {
  const label = task.checked ? 'Mark the task as open' : 'Mark the task as done'
  const style = { color: task.checked ? 'var(--success)' : 'var(--text-muted)' }

  if (onToggle === undefined) {
    return (
      <span className="shrink-0" style={style}>
        {task.checked ? '✓' : '○'}
      </span>
    )
  }

  return (
    <span
      role="checkbox"
      aria-checked={task.checked}
      aria-label={label}
      tabIndex={0}
      title={label}
      className="shrink-0 cursor-pointer select-none"
      style={style}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onToggle()
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        event.stopPropagation()
        onToggle()
      }}
    >
      {task.checked ? '✓' : '○'}
    </span>
  )
}

export function TicketCard({ ticket, onToggleTask, showProject = false }: TicketCardProps) {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: ticket.id,
    data: ticket,
  })

  // Every card is a drop target of its own: a card that is dropped on
  // another card takes its place in the lane.
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `card:${ticket.id}`,
    data: { type: 'card', phase: ticket.phase, ticketId: ticket.id },
  })

  const cardSize = useBentoStore((s) => s.kanbanCardSize)

  const isBlocked = ticket.phase === 'blocked'
  const isCancelled = ticket.phase === 'cancelled'
  const hasSymbol = ticket.symbol && ['⏳', '❌'].includes(ticket.symbol)

  // Calculate task completion
  const totalTasks = ticket.tasks?.length || 0
  const completedTasks = ticket.tasks?.filter((t) => t.checked).length || 0
  const completionPercent = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0

  // Calculate acceptance criteria completion
  const totalAC = ticket.acceptanceCriteria?.length || 0
  const completedAC = ticket.acceptanceCriteria?.filter((ac) => ac.checked).length || 0
  const acCompletionPercent = totalAC > 0 ? (completedAC / totalAC) * 100 : 0

  // The creation date of the ticket and its newest phase entry. Both are
  // found by their date, because the order of the phase history differs
  // between the files of the board and the files it writes itself.
  const created = creationDate(ticket)
  const newest = newestPhaseEntry(ticket)
  // The newest entries of the phase history. The array of the board holds
  // the newest entry first, a hand written file the oldest — the entries are
  // found by their date.
  const recent = newestPhaseEntries(ticket, 3)

  const titleStyle = {
    color: 'var(--text-primary)',
    textDecoration: isCancelled ? 'line-through' : undefined,
    opacity: isCancelled ? 0.6 : 1,
  }

  // The priority of the ticket as a pill. `blocker` and `high` wear the loud
  // colors of the house style, `medium` and `low` the quiet chip.
  const priorityLabel = ticket.priority?.toUpperCase()
  const priorityStyle =
    ticket.priority === 'blocker'
      ? { background: 'var(--danger)', color: 'white' }
      : ticket.priority === 'high'
        ? { background: 'var(--warning)', color: 'white' }
        : { background: 'var(--tag-bg)', color: 'var(--text-secondary)' }

  // The horizon of the ticket. A ticket without a horizon wears no pill.
  const horizonName =
    ticket.horizon ??
    Object.entries(ticket.metadata ?? {}).find(([key]) => key.toLowerCase() === 'horizon')?.[1] ??
    null

  return (
    <div
      ref={setDropRef}
      className="glass-card p-4 flex gap-2 transition-all"
      style={{
        opacity: isDragging ? 0.5 : 1,
        borderLeft: isBlocked
          ? '3px solid var(--danger)'
          : isCancelled
          ? '3px solid var(--text-muted)'
          : undefined,
        outline: isOver ? '2px solid var(--accent)' : undefined,
      }}
    >
      {/* Drag Handle */}
      <div
        ref={setDragRef}
        {...attributes}
        {...listeners}
        className="flex items-start pt-0.5 cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
        title="Drag to move"
      >
        <GripVertical size={16} />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <Link href={`/projects/${ticket.project}/ticket/${ticket.id}`} className="block">
          {/* Header */}
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="text-[11px] font-mono font-semibold"
                style={{ color: 'var(--text-muted)' }}
              >
                {ticket.id}
              </span>
              {hasSymbol && (
                <span
                  className="text-[14px]"
                  title={ticket.symbol === '⏳' ? 'Blocked' : 'Error'}
                >
                  {ticket.symbol}
                </span>
              )}
              {showProject && (
                <span
                  className="text-[11px] truncate"
                  style={{ color: 'var(--text-muted)' }}
                  title={ticket.project}
                >
                  {ticket.project}
                </span>
              )}
            </div>
            {/* The horizon of the ticket: a pill on the top row, right-aligned. */}
            {horizonName !== null && (
              <span
                className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                style={{ background: 'var(--tag-bg)', color: 'var(--text-secondary)' }}
                title={horizonName}
              >
                {horizonPillText(horizonName)}
              </span>
            )}
          </div>

          {/* Title — the card keeps its width: the title is clamped, the full text is in the tooltip. */}
          <h3
            className={`text-[14px] font-semibold leading-snug flex-1 mb-2 break-words ${
              cardSize === 'full' ? 'line-clamp-2' : 'line-clamp-1'
            }`}
            style={titleStyle}
            title={ticket.title}
          >
            {ticket.title}
          </h3>

          {/* Description — the compact card shows three lines, the full card four. */}
          {ticket.description && cardSize !== 'ultra-slim' && (
            <p
              className={`text-[13px] leading-relaxed mb-3 break-words ${
                cardSize === 'compact' ? 'line-clamp-3' : 'line-clamp-4'
              }`}
              style={{ color: 'var(--text-secondary)', opacity: isCancelled ? 0.6 : 1 }}
              title={ticket.description}
            >
              {ticket.description}
            </p>
          )}

          {/* Tasks — the full card lists the tasks, the compact card shows only the status. */}
          {totalTasks > 0 && cardSize !== 'ultra-slim' && (
            <div className="mb-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Tasks
                </span>
                <span
                  className="text-[11px] font-medium"
                  style={{
                    color:
                      completionPercent === 100
                        ? 'var(--success)'
                        : completionPercent >= 50
                        ? 'var(--warning)'
                        : 'var(--text-muted)',
                  }}
                >
                  {completedTasks}/{totalTasks}
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden mb-2" style={{ background: 'var(--progress-track)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${completionPercent}%`,
                    background:
                      completionPercent === 100
                        ? 'var(--success)'
                        : completionPercent >= 50
                        ? 'var(--warning)'
                        : 'var(--accent)',
                  }}
                />
              </div>
              {cardSize === 'full' && (
                <div className="space-y-1">
                  {cardTaskOrder(ticket.tasks).slice(0, 5).map((task, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-[12px] min-w-0" style={{ color: 'var(--text-secondary)' }}>
                      <TaskMarker
                        task={task}
                        onToggle={onToggleTask === undefined ? undefined : () => onToggleTask(ticket, task)}
                      />
                      <span
                        className={`min-w-0 flex-1 break-words line-clamp-2 ${task.checked ? 'line-through' : ''}`}
                        title={task.text}
                      >
                        {task.text}
                      </span>
                    </div>
                  ))}
                  {totalTasks > 5 && (
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      +{totalTasks - 5} more tasks
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Acceptance Criteria — only the full card shows them. */}
          {totalAC > 0 && cardSize === 'full' && (
            <div className="mb-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Acceptance Criteria
                </span>
                <span
                  className="text-[11px] font-medium"
                  style={{
                    color:
                      acCompletionPercent === 100
                        ? 'var(--success)'
                        : acCompletionPercent >= 50
                        ? 'var(--warning)'
                        : 'var(--text-muted)',
                  }}
                >
                  {completedAC}/{totalAC}
                </span>
              </div>
              <div className="h-1 rounded-full overflow-hidden mb-2" style={{ background: 'var(--progress-track)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${acCompletionPercent}%`,
                    background:
                      acCompletionPercent === 100
                        ? 'var(--success)'
                        : acCompletionPercent >= 50
                        ? 'var(--warning)'
                        : 'var(--accent)',
                  }}
                />
              </div>
              <div className="space-y-1">
                {cardCriteriaOrder(ticket.acceptanceCriteria).slice(0, 3).map((ac, idx) => {
                  return (
                    <div key={idx} className="flex items-start gap-2 text-[12px] min-w-0" style={{ color: 'var(--text-secondary)' }}>
                      <span className="shrink-0" style={{ color: ac.checked ? 'var(--success)' : 'var(--text-muted)' }}>
                        {ac.checked ? '✓' : '○'}
                      </span>
                      <span
                        className={`min-w-0 flex-1 break-words line-clamp-2 ${ac.checked ? 'line-through' : ''}`}
                        title={ac.text}
                      >
                        {ac.text}
                      </span>
                    </div>
                  )
                })}
                {totalAC > 3 && (
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    +{totalAC - 3} more criteria
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Questions — only the full card shows them. */}
          {ticket.questions && ticket.questions.length > 0 && cardSize === 'full' && (
            <div className="mb-3">
              <span className="text-[11px] font-medium mb-1 block" style={{ color: 'var(--text-muted)' }}>
                Questions ({ticket.questions.length})
              </span>
              <div className="space-y-1">
                {ticket.questions.slice(0, 3).map((q, idx) => (
                  <div key={idx} className="text-[12px] flex items-start gap-2 min-w-0" style={{ color: 'var(--text-secondary)' }}>
                    <span className="shrink-0">?</span>
                    <span className="min-w-0 flex-1 break-words line-clamp-2" title={q}>
                      {q}
                    </span>
                  </div>
                ))}
                {ticket.questions.length > 3 && (
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    +{ticket.questions.length - 3} more questions
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Phase History — the compact card shows the newest entry, the full card the newest three. */}
          {ticket.phaseHistory && ticket.phaseHistory.length > 0 && cardSize !== 'ultra-slim' && (
            <div className="mb-3">
              <span className="text-[11px] font-medium mb-1 block" style={{ color: 'var(--text-muted)' }}>
                Phase History
              </span>
              <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                {cardSize === 'compact' ? (
                  newest && (
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium shrink-0">{newest.phase}</span>
                      <span className="shrink-0">→</span>
                      <span className="shrink-0">{newest.date}</span>
                    </div>
                  )
                ) : (
                  <>
                    {recent.map((h, idx) => (
                      <div key={idx} className="flex items-center gap-2 min-w-0">
                        <span className="font-medium shrink-0">{h.phase}</span>
                        <span className="shrink-0">→</span>
                        <span className="shrink-0">{h.date}</span>
                        {h.notes && (
                          <span className="text-[10px] opacity-70 min-w-0 truncate" title={h.notes}>
                            ({h.notes})
                          </span>
                        )}
                      </div>
                    ))}
                    {ticket.phaseHistory.length > recent.length && (
                      <div className="text-[10px] opacity-70">+{ticket.phaseHistory.length - recent.length} earlier phases</div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Metadata */}
          <div className="flex items-center gap-2 flex-wrap">
            {priorityLabel && (
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                style={priorityStyle}
              >
                {priorityLabel}
              </span>
            )}
            {created && cardSize !== 'full' && (
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-md"
                style={{
                  background: 'var(--glass-bg-hover)',
                  color: 'var(--text-secondary)',
                }}
                title={created.title}
              >
                {created.date}
              </span>
            )}
            {cardSize === 'full' && (
              <span className="text-[12px] ml-auto" style={{ color: 'var(--text-muted)' }}>
                {new Date(ticket.modifiedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </Link>
      </div>
    </div>
  )
}
