'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ticketKey, useBentoStore } from '@/lib/store'
import { PHASES } from '@/lib/phases'
import { sortLaneTickets, dropIndexInLane } from '@/lib/kanban-order'
import { toggleTicketTask } from '@/lib/kanban-task-toggle'
import {
  canScrollLeft as canScrollLeftAt,
  canScrollRight as canScrollRightAt,
  LANE_GAP,
  laneScrollStep,
  scrollToPosition,
} from '@/lib/kanban-board'
import type { KanbanTicket, KanbanPhase, TicketTask } from '@/lib/types'
import { PHASE_CONFIG } from '@/lib/kanban-phase-config'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { DndContext, DragEndEvent, DragStartEvent, DragOverlay, closestCenter } from '@dnd-kit/core'
import { BoardToolbar, EdgeFade } from './BoardToolbar'
import { Column } from './Column'
import { ALL_HORIZONS, HorizonSelector } from './HorizonSelector'


interface BoardProps {
  project: string
  refreshKey?: number
}

/**
 * The message of a refused request.
 *
 * The server knows why it refused — a card with uncommitted work answers
 * `409` with a message. The fallback is used when the body carries no message.
 */
async function errorMessage(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { message?: unknown }
  return typeof body.message === 'string' ? body.message : fallback
}

export function Board({ project, refreshKey = 0 }: BoardProps) {
  const tickets = useBentoStore((s) => s.tickets)
  const setTickets = useBentoStore((s) => s.setTickets)
  const upsertTicket = useBentoStore((s) => s.upsertTicket)
  const moveTicketPhase = useBentoStore((s) => s.moveTicketPhase)
  const { error, showError, dismissError } = useErrorPopup()
  const [activeTicket, setActiveTicket] = useState<KanbanTicket | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  /** The horizon that narrows the lanes — `all` shows every ticket of the board. */
  const [horizon, setHorizon] = useState(ALL_HORIZONS)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  /** The scroll position of the board — kept across a refresh of the tickets. */
  const scrollLeftRef = useRef(0)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  /** The lanes that are folded into a slim bar — a state of every lane on its own. */
  const [foldedLanes, setFoldedLanes] = useState<KanbanPhase[]>([])

  /**
   * Fold a lane or unfold it.
   *
   * The fold belongs to the lane alone: the user folds the lane `done` and
   * keeps the rest open.
   */
  const toggleFold = useCallback((phase: KanbanPhase) => {
    setFoldedLanes((current) =>
      current.includes(phase)
        ? current.filter((folded) => folded !== phase)
        : [...current, phase]
    )
  }, [])

  /**
   * Read the edges of the scroller.
   *
   * The arrows of the board are dimmed when the board cannot be scrolled in
   * that direction, so the state of the two edges has to follow the scroll
   * position of the scroller.
   */
  const readEdges = useCallback(() => {
    const element = scrollerRef.current
    if (!element) return
    scrollLeftRef.current = element.scrollLeft
    setCanScrollLeft(canScrollLeftAt(element.scrollLeft))
    setCanScrollRight(
      canScrollRightAt(element.scrollLeft, element.scrollWidth, element.clientWidth)
    )
  }, [])

  /**
   * Keep a position that was asked for.
   *
   * The scroll of the browser is smooth: `element.scrollLeft` is still the old
   * position until the scroll arrives. The position that was asked for is the
   * one that is kept — the position of the element would throw the lane the
   * user was looking at away.
   */
  const keepPosition = useCallback((position: number) => {
    const element = scrollerRef.current
    if (!element) return
    scrollLeftRef.current = position
    setCanScrollLeft(canScrollLeftAt(position))
    setCanScrollRight(
      canScrollRightAt(position, element.scrollWidth, element.clientWidth)
    )
  }, [])

  /**
   * Put the board back where it was.
   *
   * The board is read again on every change of a ticket. The lane the user
   * was looking at stays in view.
   */
  useEffect(() => {
    const element = scrollerRef.current
    if (!element) return
    if (element.scrollLeft === 0 && scrollLeftRef.current > 0) {
      const target = scrollLeftRef.current
      scrollToPosition(element, target)
      // The scroll of the browser is smooth: `element.scrollLeft` is still 0
      // here. The target is the position that is kept.
      keepPosition(target)
      return
    }
    readEdges()
  }, [keepPosition, readEdges, tickets])

  useEffect(() => {
    const element = scrollerRef.current
    if (!element) return
    window.addEventListener('resize', readEdges)
    return () => window.removeEventListener('resize', readEdges)
  }, [readEdges])

  /**
   * Read the edges when a lane folds.
   *
   * A folded lane is a bar of 40 pixels: the content of the board gets
   * narrower, the board can fit into the window without a scroll. The arrows
   * follow the content of the board, not the state from before the fold.
   */
  useEffect(() => {
    readEdges()
  }, [foldedLanes, readEdges])

  /**
   * Scroll the board by about one lane.
   *
   * The step is the width of a lane plus the gap behind it, so the next lane
   * comes fully into view. The scroller keeps its position when the tickets
   * are refreshed, so the lane the user was looking at stays in view. The
   * width is the one of an open lane: a folded lane is a bar, its width is
   * not the step of the board.
   */
  const scrollByLane = useCallback((direction: -1 | 1) => {
    const element = scrollerRef.current
    if (!element) return
    const lane = element.querySelector<HTMLElement>('[data-lane]:not([data-folded])')
    const width = lane?.getBoundingClientRect().width ?? 0
    const step = width > 0 ? width + LANE_GAP : laneScrollStep()
    const max = element.scrollWidth - element.clientWidth
    const next = Math.max(0, Math.min(max, element.scrollLeft + direction * step))
    if (next === element.scrollLeft) {
      // The board cannot scroll in that direction: the edges are read again,
      // the board may have become narrower since the last read.
      readEdges()
      return
    }
    scrollToPosition(element, next)
    readEdges()
  }, [readEdges])

  const loadTickets = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch(`/api/kanban/tickets?project=${project}`, signal ? { signal } : {})
        if (!res.ok) throw new Error('Failed to fetch tickets')
        const data = await res.json()
        if (signal?.aborted) return
        const ticketMap: Record<string, KanbanTicket> = {}
        ;(data.tickets || []).forEach((t: KanbanTicket) => {
          ticketMap[ticketKey(t)] = t
        })
        setTickets(ticketMap)
      } catch (fetchError) {
        if (!signal?.aborted) {
          console.error('Failed to fetch tickets:', fetchError)
        }
      }
    },
    [project, setTickets]
  )

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setIsLoading(true)
      await loadTickets(controller.signal).finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    }

    load()
    return () => controller.abort()
  }, [loadTickets, refreshKey])

  /** Read the board again, without the spinner of the first load. */
  const refresh = useCallback(async () => {
    await loadTickets()
  }, [loadTickets])

  /**
   * Flip the marker of a task in the file of the ticket.
   *
   * The write goes through the normal ticket path: the file is read, the
   * marker of that one line is flipped and the file is written with the hash
   * of the read. A file that changed in the meantime is not overwritten — the
   * conflict is shown and the board is left as it is.
   */
  const handleToggleTask = useCallback(
    async (ticket: KanbanTicket, task: TicketTask) => {
      try {
        const result = await toggleTicketTask(ticket.project, ticket.id, task)
        if (!result.ok) {
          showError(result.error ?? `Could not toggle the task of ${ticket.id}`)
          return
        }
        await refresh()
      } catch (toggleError) {
        console.error('Failed to toggle the task:', toggleError)
        showError(`Could not toggle the task of ${ticket.id}`)
      }
    },
    [refresh, showError]
  )

  /**
   * The lanes of the project — every ticket of the board, without a filter.
   *
   * The route of the order counts the index of a drop in the lane of the
   * project, so the lane of the board has to hold the same cards.
   */
  const laneTickets = useMemo(() => {
    const grouped = PHASES.reduce((acc, phase) => {
      acc[phase] = []
      return acc
    }, {} as Record<KanbanPhase, KanbanTicket[]>)

    for (const ticket of Object.values(tickets)) {
      if (ticket.project !== project) continue
      grouped[ticket.phase]?.push(ticket)
    }

    for (const phase of PHASES) {
      grouped[phase] = sortLaneTickets(grouped[phase])
    }

    return grouped
  }, [tickets, project])

  const ticketsByPhase = useMemo(() => {
    const grouped = PHASES.reduce((acc, phase) => {
      acc[phase] = []
      return acc
    }, {} as Record<KanbanPhase, KanbanTicket[]>)

    for (const phase of PHASES) {
      // A chosen horizon narrows the lanes to the tickets of this board
      // that are in it.
      grouped[phase] = laneTickets[phase].filter(
        (ticket) => horizon === ALL_HORIZONS || ticket.horizon === horizon
      )
    }

    return grouped
  }, [laneTickets, horizon])

  function handleDragStart(event: DragStartEvent) {
    const ticket = event.active.data.current as KanbanTicket
    setActiveTicket(ticket)
  }

  /**
   * Put a card at a chosen place of its lane. The lane is counted from the
   * top, the card is dropped above or below the card it was dropped on.
   */
  async function handleReorder(ticket: KanbanTicket, phase: KanbanPhase, overTicketId: string, event: DragEndEvent) {
    if (overTicketId === ticket.id) return

    const lane = laneTickets[phase] ?? []
    const overRect = event.over?.rect
    const activeRect = event.active.rect.current.translated
    const below =
      overRect && activeRect
        ? activeRect.top + activeRect.height / 2 > overRect.top + overRect.height / 2
        : false
    // The index is counted in the lane of the project: a board that is
    // narrowed by a horizon writes the place of the card in the whole lane,
    // so the hidden cards of the other horizons keep their place.
    const targetIndex = dropIndexInLane(lane, ticket.id, overTicketId, below)
    if (targetIndex === null) return

    try {
      const res = await fetch(`/api/kanban/ticket/${project}/${ticket.id}/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ index: targetIndex }),
      })

      if (!res.ok) {
        showError(await errorMessage(res, `Could not reorder ${ticket.id}`))
        return
      }

      await refresh()
    } catch (orderError) {
      console.error('Failed to reorder ticket:', orderError)
      showError(`Could not reorder ${ticket.id}`)
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setActiveTicket(null)

    if (!over) return

    const ticket = active.data.current as KanbanTicket
    const overData = over.data.current as
      | { type?: string; phase?: KanbanPhase; ticketId?: string }
      | undefined
    const newPhase = overData?.phase as KanbanPhase | undefined

    if (!ticket || !newPhase) return

    // A card that is dropped on a folded lane is refused: the lane is a bar,
    // the card would fall into the lane next to it and change its phase
    // without a warning.
    if (overData?.type === 'folded') {
      showError(
        `The lane ${PHASE_CONFIG[newPhase].label} is folded, unfold it before you drop a card`
      )
      return
    }

    // A drop on a card of the same lane: the card changes its place in the
    // lane, the rank of the card is written.
    if (overData?.type === 'card' && newPhase === ticket.phase) {
      await handleReorder(ticket, newPhase, overData.ticketId ?? '', event)
      return
    }

    if (ticket.phase === newPhase) return

    const key = ticketKey(ticket)
    const original = useBentoStore.getState().tickets[key] ?? ticket

    try {
      const res = await fetch(`/api/kanban/ticket/${project}/${ticket.id}/phase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phase: newPhase }),
      })

      if (!res.ok) {
        if (useBentoStore.getState().tickets[key]?.phase === newPhase) {
          upsertTicket(original)
        }
        showError(await errorMessage(res, `Could not move ${ticket.id} to ${newPhase}`))
        return
      }

      await moveTicketPhase(key, newPhase)
      await refresh()
    } catch (moveError) {
      if (useBentoStore.getState().tickets[key]?.phase === newPhase) {
        upsertTicket(original)
      }
      console.error('Failed to move ticket:', moveError)
      showError(`Could not move ${ticket.id} to ${newPhase}`)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)]" />
      </div>
    )
  }

  return (
    <>
      <DndContext
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
        onDragStart={handleDragStart}
      >
        <div className="relative">
          <div className="flex items-start justify-between gap-2">
            <HorizonSelector value={horizon} onChange={setHorizon} />
            <BoardToolbar
              canScrollLeft={canScrollLeft}
              canScrollRight={canScrollRight}
              onScrollByLane={scrollByLane}
            />
          </div>

          <div className="relative -mx-4 px-4">
            <div
              ref={scrollerRef}
              onScroll={readEdges}
              data-testid="board-scroller"
              className="overflow-x-auto pb-4"
              style={{ height: 'calc(100vh - 200px)' }}
            >
              <div className="flex gap-4 min-w-max h-full">
                {PHASES.map((phase) => (
                  <Column
                    key={phase}
                    phase={phase}
                    config={PHASE_CONFIG[phase]}
                    tickets={ticketsByPhase[phase]}
                    onToggleTask={handleToggleTask}
                    folded={foldedLanes.includes(phase)}
                    onToggleFold={() => toggleFold(phase)}
                  />
                ))}
              </div>
            </div>

            {canScrollLeft && <EdgeFade side="left" />}
            {canScrollRight && <EdgeFade side="right" />}
          </div>
        </div>

        <DragOverlay>
          {activeTicket ? (
            <div
              className="glass-card p-4 opacity-90 cursor-grabbing"
              style={{ transform: 'rotate(3deg)', minWidth: 280 }}
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <h3 className="text-[14px] font-semibold leading-snug flex-1" style={{ color: 'var(--text-primary)' }}>
                  {activeTicket.title}
                </h3>
                <span className="text-[12px] font-mono" style={{ color: 'var(--text-muted)' }}>
                  {activeTicket.id}
                </span>
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      <ErrorPopup error={error} onDismiss={dismissError} />
    </>
  )
}
