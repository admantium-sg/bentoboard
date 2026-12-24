'use client'

import { usePathname } from 'next/navigation'

import { isBoardPath } from '@/lib/board-width'

/**
 * The width of the content of a page.
 *
 * The board of a project takes the whole window: its eight lanes are the main
 * view of the app. Every other page keeps the narrow, centred width of the
 * app — the same width it had before the board asked for the room.
 */
export function ContentWidth({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const wide = isBoardPath(pathname)

  return (
    <div
      className={
        wide
          ? 'w-full px-4 py-6 pb-28 md:pb-12'
          : 'max-w-5xl mx-auto px-6 sm:px-8 py-8 pb-28 md:pb-12'
      }
    >
      {children}
    </div>
  )
}
