'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { DragEndEvent, DragStartEvent } from '@dnd-kit/core'

import { PHASES } from '@/lib/phases'
import { PHASE_CONFIG } from '@/lib/kanban-phase-config'
import { dropIndexInLane, isTerminalPhase, sortLaneTickets } from '@/lib/kanban-order'
import type { KanbanPhase, KanbanTicket, TicketTask } from '@/lib/types'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { BoardShell, useBoardScroll } from './BoardShell'
import { Column } from './Column'

interface HorizonMember {
  id: string
  project: string
  phase: string
  title: string
  horizon?: string
  description?: string
  tasks?: TicketTask[]
}

interface Horizon {
  name: string
  tickets: HorizonMember[]
}

function fallbackTicket(member: HorizonMember): KanbanTicket {
  const [acronym = '', digits = '0'] = member.id.split('-')
  return {
    id: member.id,
    project: member.project,
    acronym,
    number: Number.parseInt(digits, 10) || 0,
    title: member.title,
    description: member.description ?? '',
    tasks: member.tasks ?? [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    priority: 'medium',
    horizon: member.horizon,
    metadata: {},
    phase: (PHASES as readonly string[]).includes(member.phase) ? (member.phase as KanbanPhase) : 'backlog',
    phaseHistory: [],
    attempts: [],
    filePath: '',
    modifiedAt: new Date().toISOString(),
  }
}

export function HorizonBoard({ name }: { name: string }) {
  const [horizon, setHorizon] = useState<Horizon | null>(null)
  const [tickets, setTickets] = useState<KanbanTicket[]>([])
  const [boards, setBoards] = useState<Record<string, KanbanTicket[]>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeTicket, setActiveTicket] = useState<KanbanTicket | null>(null)
  const { error, showError, dismissError } = useErrorPopup()
  const { scrollerRef, canScrollLeft, canScrollRight, readEdges, scrollByLane } = useBoardScroll()

  const load = useCallback(async () => {
    const horizonsRes = await fetch('/api/kanban/horizons')
    if (!horizonsRes.ok) throw new Error('Failed to fetch the horizons')
    const horizonsData = await horizonsRes.json()
    const list = (horizonsData.horizons || []) as Horizon[]
    const found = list.find((entry) => entry.name === name) ?? null
    setHorizon(found)

    const members = found?.tickets ?? []
    const projects = [...new Set(members.map((member) => member.project))]
    const loaded = await Promise.all(
      projects.map(async (project) => {
        const res = await fetch(`/api/kanban/tickets?project=${project}`)
        if (!res.ok) return [] as KanbanTicket[]
        const data = await res.json()
        return (data.tickets || []) as KanbanTicket[]
      })
    )

    const byKey = new Map<string, KanbanTicket>()
    const byProject: Record<string, KanbanTicket[]> = {}
    projects.forEach((project, index) => {
      byProject[project] = loaded[index] ?? []
      for (const ticket of byProject[project]) byKey.set(`${ticket.project}/${ticket.id}`, ticket)
    })
    setBoards(byProject)

    setTickets(
      members.map((member) => {
        const ticket = byKey.get(`${member.project}/${member.id}`)
        if (ticket === undefined) return fallbackTicket(member)
        return { ...ticket, horizon: ticket.horizon ?? member.horizon ?? name }
      })
    )
  }, [name])

  useEffect(() => {
    let cancelled = false

    async function fetchHorizon() {
      setIsLoading(true)
      try {
        await load()
        if (!cancelled) setLoadError(null)
      } catch (error) {
        console.error('Failed to fetch the horizon:', error)
        if (!cancelled) setLoadError('The horizons could not be read.')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    fetchHorizon()
    return () => {
      cancelled = true
    }
  }, [load])

  const ticketsByPhase = useMemo(() => {
    const grouped = PHASES.reduce((acc, phase) => {
      acc[phase] = []
      return acc
    }, {} as Record<KanbanPhase, KanbanTicket[]>)

    for (const ticket of tickets) {
      grouped[ticket.phase]?.push(ticket)
    }

    return grouped
  }, [tickets])

  const projectLane = useCallback(
    (phase: KanbanPhase, project: string): KanbanTicket[] =>
      sortLaneTickets((boards[project] ?? []).filter((ticket) => ticket.phase === phase)),
    [boards]
  )

  function handleDragStart(event: DragStartEvent) {
    setActiveTicket(event.active.data.current as KanbanTicket)
  }

  async function writeOrder(ticket: KanbanTicket, phase: KanbanPhase, index: number) {
    const res = await fetch(`/api/kanban/ticket/${ticket.project}/${ticket.id}/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      showError(
        typeof data.message === 'string'
          ? data.message
          : `Could not place ${ticket.id} in the lane ${PHASE_CONFIG[phase].label}`
      )
      return false
    }
    return true
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveTicket(null)
    const { active, over } = event
    if (!over) return

    const ticket = active.data.current as KanbanTicket | undefined
    const overData = over.data.current as { type?: string; phase?: KanbanPhase; ticketId?: string } | undefined
    const newPhase = overData?.phase
    if (ticket === undefined || newPhase === undefined) return

    const lane = projectLane(newPhase, ticket.project)
    const overTicketId = overData?.type === 'card' ? overData.ticketId : undefined
    const overRect = event.over?.rect
    const activeRect = event.active.rect.current.translated
    const below =
      overRect && activeRect
        ? activeRect.top + activeRect.height / 2 > overRect.top + overRect.height / 2
        : false
    const targetIndex =
      overTicketId === undefined ? lane.length : dropIndexInLane(lane, ticket.id, overTicketId, below)
    if (targetIndex === null) return

    if (newPhase === ticket.phase) {
      if (overTicketId === undefined || isTerminalPhase(newPhase)) return
      await writeOrder(ticket, newPhase, targetIndex)
      await load()
      return
    }

    try {
      const res = await fetch(`/api/kanban/ticket/${ticket.project}/${ticket.id}/phase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phase: newPhase }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        showError(
          typeof data.message === 'string'
            ? data.message
            : `Could not move ${ticket.id} to ${PHASE_CONFIG[newPhase].label}`
        )
        return
      }
    } catch (moveError) {
      console.error('Failed to move the card:', moveError)
      showError(`Could not move ${ticket.id} to ${PHASE_CONFIG[newPhase].label}`)
      return
    }
    if (overTicketId !== undefined && !isTerminalPhase(newPhase)) {
      await writeOrder(ticket, newPhase, targetIndex)
    }
    await load()
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)]" />
      </div>
    )
  }

  if (loadError !== null) {
    return (
      <div className="glass-card p-8 text-center">
        <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
          {loadError}
        </p>
      </div>
    )
  }

  if (horizon === null) {
    return (
      <div className="glass-card p-8 text-center">
        <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
          The horizon does not exist.
        </p>
      </div>
    )
  }

  return (
    <>
      <BoardShell
        testId="horizon-board-scroller"
        scrollerRef={scrollerRef}
        onScroll={readEdges}
        canScrollLeft={canScrollLeft}
        canScrollRight={canScrollRight}
        onScrollByLane={scrollByLane}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        activeTicket={activeTicket}
        lanes={PHASES.map((phase) => (
          <Column
            key={phase}
            phase={phase}
            config={PHASE_CONFIG[phase]}
            tickets={ticketsByPhase[phase]}
            showProject
          />
        ))}
      />
      <ErrorPopup error={error} onDismiss={dismissError} />
    </>
  )
}
