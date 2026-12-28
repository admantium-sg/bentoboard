'use client'

import { usePathname } from 'next/navigation'

import { isBoardPath } from '@/lib/board-width'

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
