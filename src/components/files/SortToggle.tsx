'use client'

import { ArrowDownWideNarrow } from 'lucide-react'

interface SortToggleProps {
  /** The files are sorted by their modification time. */
  active: boolean
  /** Switch the order. */
  onToggle: () => void
  /** Always visible — the file list hides the button until the row is hovered. */
  visible?: boolean
  /** Extra classes for the place of the button. */
  className?: string
}

/**
 * The button that switches the order of the files between name and
 * modification time.
 *
 * The file list and the inbox use the same button, so the two views behave
 * the same way.
 */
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
