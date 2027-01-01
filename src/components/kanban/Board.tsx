'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ticketKey, useBentoStore } from '@/lib/store'
import { PHASES } from '@/lib/phases'
import { sortLaneTickets, dropIndexInLane } from '@/lib/kanban-order'
import { cardHorizonName } from '@/lib/kanban-card'
import { toggleTicketTask } from '@/lib/kanban-task-toggle'
import { scrollToPosition } from '@/lib/kanban-board'
import type { KanbanTicket, KanbanPhase, TicketTask } from '@/lib/types'
import { PHASE_CONFIG } from '@/lib/kanban-phase-config'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import { BoardShell, useBoardScroll } from './BoardShell'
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
  const [foldedLanes, setFoldedLanes] = useState<KanbanPhase[]>([])
  const { scrollerRef, positionRef, canScrollLeft, canScrollRight, readEdges, keepPosition, scrollByLane } =
    useBoardScroll()

  const toggleFold = useCallback((phase: KanbanPhase) => {
    setFoldedLanes((current) =>
      current.includes(phase)
        ? current.filter((folded) => folded !== phase)
        : [...current, phase]
    )
  }, [])

  useEffect(() => {
    const element = scrollerRef.current
    if (!element) return
    if (element.scrollLeft === 0 && positionRef.current > 0) {
      const target = positionRef.current
      scrollToPosition(element, target)
      keepPosition(target)
      return
    }
    readEdges()
  }, [keepPosition, positionRef, readEdges, scrollerRef, tickets])

  useEffect(() => {
    readEdges()
  }, [foldedLanes, readEdges])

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
        (ticket) => horizon === ALL_HORIZONS || cardHorizonName(ticket) === horizon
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
      <BoardShell
        testId="board-scroller"
        scrollerRef={scrollerRef}
        onScroll={readEdges}
        canScrollLeft={canScrollLeft}
        canScrollRight={canScrollRight}
        onScrollByLane={scrollByLane}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        activeTicket={activeTicket}
        toolbar={<HorizonSelector value={horizon} onChange={setHorizon} />}
        lanes={PHASES.map((phase) => (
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
      />
      <ErrorPopup error={error} onDismiss={dismissError} />
    </>
  )
}
