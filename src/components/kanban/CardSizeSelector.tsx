'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

import { useBentoStore } from '@/lib/store'
import { KANBAN_CARD_SIZES, kanbanCardSizeLabel } from '@/lib/kanban-card'

/**
 * The control that switches the size of the cards on the board.
 *
 * The button carries the name of the control and the active size; the list
 * holds the three sizes and marks the active one.
 */
export function CardSizeSelector() {
  const cardSize = useBentoStore((s) => s.kanbanCardSize)
  const setKanbanCardSize = useBentoStore((s) => s.setKanbanCardSize)
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return

    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-xl transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 enabled:hover:bg-[var(--glass-bg-hover)]"
        style={{
          color: 'var(--text-secondary)',
          background: 'var(--glass-bg)',
          border: '1px solid var(--border-subtle)',
          boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
        }}
      >
        <span>Kanban Card Size</span>
        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
          {kanbanCardSizeLabel(cardSize)}
        </span>
        <ChevronDown size={14} />
      </button>

      {isOpen && (
        <ul
          role="listbox"
          aria-label="Kanban Card Size"
          className="absolute right-0 z-20 mt-1.5 min-w-[160px] rounded-xl p-1 shadow-lg"
          style={{
            background: 'var(--glass-bg-hover)',
            border: '1px solid var(--border-subtle)',
            backdropFilter: 'var(--glass-blur)',
          }}
        >
          {KANBAN_CARD_SIZES.map((option) => {
            const isActive = option.value === cardSize
            return (
              <li key={option.value} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => {
                    setKanbanCardSize(option.value)
                    setIsOpen(false)
                  }}
                  className="w-full flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg text-left cursor-pointer transition-colors hover:bg-[var(--nav-item-hover)]"
                  style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                >
                  <span className={isActive ? 'font-semibold' : ''}>{option.label}</span>
                  {isActive && <Check size={13} />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
