'use client'

import { ArrowDownWideNarrow } from 'lucide-react'

interface SortToggleProps {
  active: boolean
  onToggle: () => void
  visible?: boolean
  className?: string
}

export function SortToggle({ active, onToggle, visible = true, className = '' }: SortToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={`p-1 rounded-lg transition-opacity hover:bg-[var(--nav-item-hover)] ${visible ? '' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'} ${className}`}
      title={active ? 'Sort files by name' : 'Sort files by modification time'}
      aria-label={active ? 'Sort files by name' : 'Sort files by modification time'}
    >
      <ArrowDownWideNarrow size={14} style={{ color: active ? 'var(--accent-text)' : 'var(--text-muted)' }} />
    </button>
  )
}
