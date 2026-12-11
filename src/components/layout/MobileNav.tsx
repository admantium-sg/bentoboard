'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { Inbox, FileText, Files, Folder, FolderOpen, FlaskConical } from 'lucide-react'
import { MOBILE_ENTRIES } from '@/lib/navigation-spec'
import { SessionMenu } from '@/components/layout/SessionMenu'

const ICONS: Record<string, ReactNode> = {
  '/inbox': <Inbox size={20} strokeWidth={1.75} />,
  '/projects': <FolderOpen size={20} strokeWidth={1.75} />,
  '/skills': <FileText size={20} strokeWidth={1.75} />,
  '/research': <FlaskConical size={20} strokeWidth={1.75} />,
  '/file-list': <Folder size={20} strokeWidth={1.75} />,
  '/file-explorer': <Files size={20} strokeWidth={1.75} />,
}

export function MobileNav() {
  const pathname = usePathname()

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 md:hidden">
      {/* Who is signed in and the way out. The sidebar is hidden on a phone. */}
      <div
        className="flex items-center px-3"
        style={{
          background: 'var(--glass-sidebar)',
          backdropFilter: 'var(--glass-blur-heavy)',
          WebkitBackdropFilter: 'var(--glass-blur-heavy)',
          borderTop: '1px solid var(--divider)',
        }}
      >
        <SessionMenu variant="sidebar" />
      </div>
      <div
        className="flex items-center justify-around px-2 py-2"
        style={{
          background: 'var(--glass-sidebar)',
          backdropFilter: 'var(--glass-blur-heavy)',
          WebkitBackdropFilter: 'var(--glass-blur-heavy)',
          borderTop: '1px solid var(--divider)',
        }}
      >
        {MOBILE_ENTRIES.map((entry) => {
          const isActive = pathname === entry.href || pathname.startsWith(entry.href + '/')

          return (
            <Link
              key={entry.href}
              href={entry.href}
              className="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all duration-150 relative"
              style={{ color: isActive ? 'var(--nav-item-active-text)' : 'var(--text-muted)' }}
            >
              {ICONS[entry.href]}
              <span className="text-[9px] font-medium tracking-wide">
                {entry.shortLabel ?? entry.label}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
