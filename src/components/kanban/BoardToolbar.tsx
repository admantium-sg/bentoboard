'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'

import { PHASES } from '@/lib/phases'

interface BoardToolbarProps {
  canScrollLeft: boolean
  canScrollRight: boolean
  onScrollByLane: (direction: -1 | 1) => void
}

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
