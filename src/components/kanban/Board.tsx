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
  const [horizon, setHorizon] = useState(ALL_HORIZONS)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const scrollLeftRef = useRef(0)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const [foldedLanes, setFoldedLanes] = useState<KanbanPhase[]>([])

  const toggleFold = useCallback((phase: KanbanPhase) => {
    setFoldedLanes((current) =>
      current.includes(phase)
        ? current.filter((folded) => folded !== phase)
        : [...current, phase]
    )
  }, [])

  const readEdges = useCallback(() => {
    const element = scrollerRef.current
    if (!element) return
    scrollLeftRef.current = element.scrollLeft
    setCanScrollLeft(canScrollLeftAt(element.scrollLeft))
    setCanScrollRight(
      canScrollRightAt(element.scrollLeft, element.scrollWidth, element.clientWidth)
    )
  }, [])

  const keepPosition = useCallback((position: number) => {
    const element = scrollerRef.current
    if (!element) return
    scrollLeftRef.current = position
    setCanScrollLeft(canScrollLeftAt(position))
    setCanScrollRight(
      canScrollRightAt(position, element.scrollWidth, element.clientWidth)
    )
  }, [])

  useEffect(() => {
    const element = scrollerRef.current
    if (!element) return
    if (element.scrollLeft === 0 && scrollLeftRef.current > 0) {
      const target = scrollLeftRef.current
      scrollToPosition(element, target)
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

  useEffect(() => {
    readEdges()
  }, [foldedLanes, readEdges])

  const scrollByLane = useCallback((direction: -1 | 1) => {
    const element = scrollerRef.current
    if (!element) return
    const lane = element.querySelector<HTMLElement>('[data-lane]:not([data-folded])')
    const width = lane?.getBoundingClientRect().width ?? 0
    const step = width > 0 ? width + LANE_GAP : laneScrollStep()
    const max = element.scrollWidth - element.clientWidth
    const next = Math.max(0, Math.min(max, element.scrollLeft + direction * step))
    if (next === element.scrollLeft) {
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

  const refresh = useCallback(async () => {
    await loadTickets()
  }, [loadTickets])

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

  async function handleReorder(ticket: KanbanTicket, phase: KanbanPhase, overTicketId: string, event: DragEndEvent) {
    if (overTicketId === ticket.id) return

    const lane = laneTickets[phase] ?? []
    const overRect = event.over?.rect
    const activeRect = event.active.rect.current.translated
    const below =
      overRect && activeRect
        ? activeRect.top + activeRect.height / 2 > overRect.top + overRect.height / 2
        : false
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

    if (overData?.type === 'folded') {
      showError(
        `The lane ${PHASE_CONFIG[newPhase].label} is folded, unfold it before you drop a card`
      )
      return
    }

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
