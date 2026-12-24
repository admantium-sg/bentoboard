'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'

import { PHASES } from '@/lib/phases'

interface BoardToolbarProps {
  /** Can the board scroll to the left? */
  canScrollLeft: boolean
  /** Can the board scroll to the right? */
  canScrollRight: boolean
  /** A click on an arrow scrolls the board by about one lane. */
  onScrollByLane: (direction: -1 | 1) => void
}

/**
 * The row above the board: the number of the lanes and the two arrows.
 *
 * The arrows scroll the board by about one lane. An arrow that cannot scroll
 * is dimmed and disabled — the board says so, instead of leaving the user
 * with a button that does nothing.
 */
export function BoardToolbar({ canScrollLeft, canScrollRight, onScrollByLane }: BoardToolbarProps) {
  return (
    <div className="flex items-center justify-end gap-2 mb-2" data-testid="board-toolbar">
      <span className="text-[12px] mr-1" style={{ color: 'var(--text-muted)' }}>
        {PHASES.length} lanes
      </span>
      <button
        type="button"
        aria-label="Scroll the board left"
        onClick={() => onScrollByLane(-1)}
        disabled={!canScrollLeft}
        className="inline-flex items-center justify-center w-7 h-7 rounded-lg transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 enabled:hover:bg-[var(--glass-bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          color: 'var(--text-secondary)',
          background: 'var(--glass-bg)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <ChevronLeft size={15} />
      </button>
      <button
        type="button"
        aria-label="Scroll the board right"
        onClick={() => onScrollByLane(1)}
        disabled={!canScrollRight}
        className="inline-flex items-center justify-center w-7 h-7 rounded-lg transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 enabled:hover:bg-[var(--glass-bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          color: 'var(--text-secondary)',
          background: 'var(--glass-bg)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <ChevronRight size={15} />
      </button>
    </div>
  )
}

/**
 * The fade at the edge where the board continues.
 *
 * The scroller of the board has an invisible scrollbar, so a user who does
 * not scroll never learns that other lanes are waiting. The fade says it
 * without a word.
 */
export function EdgeFade({ side }: { side: 'left' | 'right' }) {
  const gradient =
    side === 'right'
      ? 'linear-gradient(to right, transparent, var(--bg-base))'
      : 'linear-gradient(to left, transparent, var(--bg-base))'

  return (
    <div
      aria-hidden="true"
      data-testid={`edge-fade-${side}`}
      className={`pointer-events-none absolute top-0 bottom-0 w-10 ${side === 'right' ? 'right-0' : 'left-0'}`}
      style={{ background: gradient }}
    />
  )
}
