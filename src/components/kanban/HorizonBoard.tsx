'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, closestCenter } from '@dnd-kit/core'

import { PHASES } from '@/lib/phases'
import { PHASE_CONFIG } from '@/lib/kanban-phase-config'
import {
  canScrollLeft as canScrollLeftAt,
  canScrollRight as canScrollRightAt,
  LANE_GAP,
  laneScrollStep,
  scrollToPosition,
} from '@/lib/kanban-board'
import type { KanbanPhase, KanbanTicket } from '@/lib/types'
import { BoardToolbar, EdgeFade } from './BoardToolbar'
import { Column } from './Column'

interface HorizonMember {
  id: string
  project: string
  phase: string
  title: string
  horizon?: string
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
    description: '',
    tasks: [],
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
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeTicket, setActiveTicket] = useState<KanbanTicket | null>(null)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const readEdges = useCallback(() => {
    const element = scrollerRef.current
    if (!element) return
    setCanScrollLeft(canScrollLeftAt(element.scrollLeft))
    setCanScrollRight(canScrollRightAt(element.scrollLeft, element.scrollWidth, element.clientWidth))
  }, [])

  useEffect(() => {
    const element = scrollerRef.current
    if (!element) return
    window.addEventListener('resize', readEdges)
    return () => window.removeEventListener('resize', readEdges)
  }, [readEdges])

  const scrollByLane = useCallback(
    (direction: -1 | 1) => {
      const element = scrollerRef.current
      if (!element) return
      const lane = element.querySelector<HTMLElement>('[data-lane]')
      const width = lane?.getBoundingClientRect().width ?? 0
      const step = width > 0 ? width + LANE_GAP : laneScrollStep()
      const max = element.scrollWidth - element.clientWidth
      const next = Math.max(0, Math.min(max, element.scrollLeft + direction * step))
      if (next === element.scrollLeft) return
      scrollToPosition(element, next)
      readEdges()
    },
    [readEdges]
  )

  const load = useCallback(async () => {
    const horizonsRes = await fetch('/api/kanban/horizons')
    if (!horizonsRes.ok) throw new Error('Failed to fetch the horizons')
    const horizonsData = await horizonsRes.json()
    const list = (horizonsData.horizons || []) as Horizon[]
    const found = list.find((entry) => entry.name === name) ?? null
    setHorizon(found)

    const members = found?.tickets ?? []
    const projects = [...new Set(members.map((member) => member.project))]
    const boards = await Promise.all(
      projects.map(async (project) => {
        const res = await fetch(`/api/kanban/tickets?project=${project}`)
        if (!res.ok) return [] as KanbanTicket[]
        const data = await res.json()
        return (data.tickets || []) as KanbanTicket[]
      })
    )

    const byKey = new Map<string, KanbanTicket>()
    for (const board of boards) {
      for (const ticket of board) byKey.set(`${ticket.project}/${ticket.id}`, ticket)
    }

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

  function handleDragStart(event: DragStartEvent) {
    setActiveTicket(event.active.data.current as KanbanTicket)
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveTicket(null)
    const { active, over } = event
    if (!over) return

    const ticket = active.data.current as KanbanTicket | undefined
    const overData = over.data.current as { type?: string; phase?: KanbanPhase } | undefined
    const newPhase = overData?.phase
    if (ticket === undefined || newPhase === undefined) return
    if (ticket.phase === newPhase) return

    try {
      const res = await fetch(`/api/kanban/ticket/${ticket.project}/${ticket.id}/phase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phase: newPhase }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        console.error('Could not move the card:', data)
        return
      }
      await load()
    } catch (error) {
      console.error('Failed to move the card:', error)
    }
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
    <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd} onDragStart={handleDragStart}>
      <div className="relative">
        <div className="flex items-start justify-end gap-2">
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
            data-testid="horizon-board-scroller"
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
                  showProject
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
          <div className="glass-card p-4 opacity-90 cursor-grabbing" style={{ transform: 'rotate(3deg)', minWidth: 280 }}>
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
  )
}
