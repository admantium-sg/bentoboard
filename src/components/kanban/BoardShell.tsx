'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, closestCenter } from '@dnd-kit/core'

import {
  canScrollLeft as canScrollLeftAt,
  canScrollRight as canScrollRightAt,
  laneScrollStep,
  laneScrollTarget,
  scrollToPosition,
  type LanePosition,
} from '@/lib/kanban-board'
import type { KanbanTicket } from '@/lib/types'
import { BoardToolbar, EdgeFade } from './BoardToolbar'

function lanePositions(element: HTMLElement): LanePosition[] {
  const origin = element.getBoundingClientRect().left
  return [...element.querySelectorAll<HTMLElement>('[data-lane]')].map((lane) => {
    const rect = lane.getBoundingClientRect()
    return {
      offset: rect.left - origin + element.scrollLeft,
      width: rect.width,
      folded: lane.hasAttribute('data-folded'),
    }
  })
}

export interface BoardScroll {
  scrollerRef: RefObject<HTMLDivElement | null>
  positionRef: RefObject<number>
  canScrollLeft: boolean
  canScrollRight: boolean
  readEdges: () => void
  keepPosition: (position: number) => void
  restorePosition: () => boolean
  scrollByLane: (direction: -1 | 1) => void
}

export function useBoardScroll(): BoardScroll {
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const positionRef = useRef(0)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const readEdges = useCallback(() => {
    const element = scrollerRef.current
    if (!element) return
    positionRef.current = element.scrollLeft
    setCanScrollLeft(canScrollLeftAt(element.scrollLeft))
    setCanScrollRight(canScrollRightAt(element.scrollLeft, element.scrollWidth, element.clientWidth))
  }, [])

  const keepPosition = useCallback((position: number) => {
    const element = scrollerRef.current
    if (!element) return
    positionRef.current = position
    setCanScrollLeft(canScrollLeftAt(position))
    setCanScrollRight(canScrollRightAt(position, element.scrollWidth, element.clientWidth))
  }, [])

  const restorePosition = useCallback(() => {
    const element = scrollerRef.current
    if (!element) return false
    if (element.scrollLeft !== 0 || positionRef.current <= 0) return false
    const target = positionRef.current
    scrollToPosition(element, target)
    keepPosition(target)
    return true
  }, [keepPosition])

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
      const max = element.scrollWidth - element.clientWidth
      const target = laneScrollTarget(lanePositions(element), element.scrollLeft, direction)
      const next =
        target === null
          ? Math.max(0, Math.min(max, element.scrollLeft + direction * laneScrollStep()))
          : Math.max(0, Math.min(max, target))
      if (next === element.scrollLeft) {
        readEdges()
        return
      }
      scrollToPosition(element, next)
      readEdges()
    },
    [readEdges]
  )

  return {
    scrollerRef,
    positionRef,
    canScrollLeft,
    canScrollRight,
    readEdges,
    keepPosition,
    restorePosition,
    scrollByLane,
  }
}

interface BoardShellProps {
  testId: string
  scrollerRef: RefObject<HTMLDivElement | null>
  onScroll: () => void
  canScrollLeft: boolean
  canScrollRight: boolean
  onScrollByLane: (direction: -1 | 1) => void
  onDragStart: (event: DragStartEvent) => void
  onDragEnd: (event: DragEndEvent) => void
  activeTicket: KanbanTicket | null
  toolbar?: ReactNode
  lanes: ReactNode
}

export function BoardShell({
  testId,
  scrollerRef,
  onScroll,
  canScrollLeft,
  canScrollRight,
  onScrollByLane,
  onDragStart,
  onDragEnd,
  activeTicket,
  toolbar,
  lanes,
}: BoardShellProps) {
  return (
    <DndContext collisionDetection={closestCenter} onDragEnd={onDragEnd} onDragStart={onDragStart}>
      <div className="relative">
        <div
          className={`flex items-start gap-2 ${toolbar === undefined ? 'justify-end' : 'justify-between'}`}
        >
          {toolbar}
          <BoardToolbar
            canScrollLeft={canScrollLeft}
            canScrollRight={canScrollRight}
            onScrollByLane={onScrollByLane}
          />
        </div>

        <div className="relative -mx-4 px-4">
          <div
            ref={scrollerRef}
            onScroll={onScroll}
            data-testid={testId}
            className="overflow-x-auto pb-4"
            style={{ height: 'calc(100vh - 200px)' }}
          >
            <div className="flex gap-4 min-w-max h-full">{lanes}</div>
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
              <h3
                className="text-[14px] font-semibold leading-snug flex-1"
                style={{ color: 'var(--text-primary)' }}
              >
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
