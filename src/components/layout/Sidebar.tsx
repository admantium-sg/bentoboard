'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { SyncStatus } from '@/lib/git/sync'
import { FILE_EXPLORER, FILE_LIST, FOOTER, MENU } from '@/lib/navigation-spec'
import { SessionMenu } from '@/components/layout/SessionMenu'
import { useBentoStore } from '@/lib/store'
import { useThemeStore } from '@/lib/theme'
import { cn } from '@/lib/utils'
import {
  FolderTree,
  FolderOpen,
  LayoutDashboard,
  Inbox,
  GraduationCap,
  FlaskConical,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  TreePine,
  Sunset,
  MountainSnow,
} from 'lucide-react'

/** The menu of the workspace. Fixed order, no folders from the repository. */
const MENU_ICONS: Record<string, ReactNode> = {
  '/inbox': <Inbox size={18} strokeWidth={1.6} />,
  '/projects': <LayoutDashboard size={18} strokeWidth={1.6} />,
  '/skills': <GraduationCap size={18} strokeWidth={1.6} />,
  '/research': <FlaskConical size={18} strokeWidth={1.6} />,
  '/file-list': <FolderTree size={18} strokeWidth={1.6} />,
  '/file-explorer': <FolderOpen size={18} strokeWidth={1.6} />,
  '/settings': <Settings size={18} strokeWidth={1.6} />,
}

function MenuLink({
  href,
  active,
  icon,
  label,
  collapsed,
}: {
  href: string
  active: boolean
  icon: ReactNode
  label: string
  collapsed: boolean
}) {
  return (
    <Link
      href={href}
      title={label}
      aria-label={collapsed ? label : undefined}
      className={cn(
        'flex items-center rounded-xl py-2.5 font-medium transition-all duration-150',
        collapsed ? 'justify-center px-0' : 'gap-3 px-3'
      )}
      style={{
        background: active ? 'var(--nav-item-active)' : 'transparent',
        color: active ? 'var(--nav-item-active-text)' : 'var(--nav-item-text)',
      }}
      onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--nav-item-hover)' }}
      onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
    >
      {icon}
      {!collapsed && <span className="flex-1 text-[14px]">{label}</span>}
    </Link>
  )
}

/**
 * The reason of a failed push, short enough for the status line.
 * The full text stays in the tooltip of the line.
 */
function statusReason(status: SyncStatus): string | undefined {
  if (status.lastResult === 'ok') return undefined
  const reason = status.error ?? status.conflict
  if (reason === undefined || reason === '') return undefined
  return reason.length > 48 ? `${reason.slice(0, 45)}…` : reason
}

function isSyncStatus(value: unknown): value is SyncStatus {
  if (typeof value !== 'object' || value === null) return false
  if (!('repoPath' in value) || typeof value.repoPath !== 'string') return false
  if (!('branch' in value) || typeof value.branch !== 'string') return false
  if (!('ahead' in value) || typeof value.ahead !== 'number') return false
  if (!('lastPushAt' in value) || !('lastResult' in value)) return false
  if ('conflict' in value && typeof value.conflict !== 'string') return false
  if ('error' in value && typeof value.error !== 'string') return false

  return typeof value.lastPushAt === 'string' || value.lastPushAt === null
}

export function Sidebar() {
  const pathname = usePathname()
  const { sidebarCollapsed, setSidebarCollapsed } = useBentoStore()
  const { theme, cycle } = useThemeStore()
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const refresh = async () => {
      try {
        const response = await fetch('/api/git/status', { signal: controller.signal })
        if (!response.ok) return
        const payload: unknown = await response.json()
        if (isSyncStatus(payload)) setSyncStatus(payload)
      } catch {
      }
    }
    void refresh()
    const timer = setInterval(() => { void refresh() }, 30000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [])

  const isDark = theme === 'dark'
  const isForest = theme === 'forest'
  const isDesert = theme === 'desert'
  const isMountain = theme === 'mountain'

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

  // The reason of a failed push, named next to the state of the branch.
  const reason = syncStatus === null ? undefined : statusReason(syncStatus)

  return (
    <aside
      className={cn(
        'glass-sidebar fixed left-0 top-0 h-full z-40 flex flex-col transition-all duration-300',
        sidebarCollapsed ? 'w-[68px]' : 'w-64'
      )}
    >
      {/* Logo — generous top padding, clear hierarchy */}
      <div
        className={cn(
          'flex items-center gap-3.5 px-5 pt-7 pb-6',
          sidebarCollapsed && 'justify-center px-0'
        )}
        style={{ borderBottom: '1px solid var(--divider)' }}
      >
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{
            background: isForest
              ? 'linear-gradient(135deg, #4ADE80, #16A34A)'
              : isDesert
              ? 'linear-gradient(135deg, #F0A040, #C2602A)'
              : isMountain
              ? 'linear-gradient(135deg, #7ABAFF, #3A6ED8)'
              : isDark
              ? 'linear-gradient(135deg, #FACC15, #EAB308)'
              : 'linear-gradient(135deg, #3B82F6, #6366F1)',
            boxShadow: isForest
              ? '0 2px 10px rgba(74,222,128,0.30)'
              : isDesert
              ? '0 2px 10px rgba(240,160,64,0.30)'
              : isMountain
              ? '0 2px 10px rgba(59,125,216,0.30)'
              : isDark
              ? '0 2px 10px rgba(250,204,21,0.30)'
              : '0 2px 10px rgba(59,130,246,0.30)',
          }}
        >
          <span className="text-[16px]">🍣</span>
        </div>
        {!sidebarCollapsed && (
          <div>
            <div className="text-[15px] font-semibold tracking-tight leading-tight" style={{ color: 'var(--text-primary)' }}>
              BentoBoard
            </div>
            <div className="text-[12px] mt-0.5 leading-tight" style={{ color: 'var(--text-muted)' }}>
              Shared Workspace
            </div>
          </div>
        )}
      </div>

      {/* Main nav */}
      <nav className="flex flex-1 flex-col overflow-y-auto py-4 px-3 space-y-1">
        {MENU.map((entry) => (
          <MenuLink
            key={entry.href}
            href={entry.href}
            active={isActive(entry.href)}
            icon={MENU_ICONS[entry.href]}
            label={entry.label}
            collapsed={sidebarCollapsed}
          />
        ))}

        {/* Divider */}
        <div className="h-px mx-2 my-3" style={{ background: 'var(--divider)' }} />

        {/* The file list and the file explorer show the folders of the repository */}
        <MenuLink
          href={FILE_LIST.href}
          active={isActive(FILE_LIST.href)}
          icon={MENU_ICONS[FILE_LIST.href]}
          label={FILE_LIST.label}
          collapsed={sidebarCollapsed}
        />

        <MenuLink
          href={FILE_EXPLORER.href}
          active={isActive(FILE_EXPLORER.href)}
          icon={MENU_ICONS[FILE_EXPLORER.href]}
          label={FILE_EXPLORER.label}
          collapsed={sidebarCollapsed}
        />

        {/* Spacer keeps the settings at the bottom of the bar */}
        <div className="flex-1" />

        {/* Settings */}
        <MenuLink
          href={FOOTER.href}
          active={isActive(FOOTER.href)}
          icon={MENU_ICONS[FOOTER.href]}
          label={FOOTER.label}
          collapsed={sidebarCollapsed}
        />

        {/* Collapse toggle */}
        <button
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          title={sidebarCollapsed ? 'Expand' : 'Collapse'}
          className={cn(
            'w-full flex items-center rounded-xl py-2.5 font-medium transition-all duration-150 text-left',
            sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
          )}
          style={{ color: 'var(--text-muted)' }}
          onMouseEnter={(e) => (e.currentTarget as HTMLElement).style.background = 'var(--nav-item-hover)'}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
        >
          {sidebarCollapsed ? <ChevronRight size={16} strokeWidth={2} /> : <ChevronLeft size={16} strokeWidth={2} />}
          {!sidebarCollapsed && <span className="flex-1 text-[14px]">Collapse</span>}
        </button>
      </nav>

      {/* Bottom controls */}
      <div className="px-3 py-3 space-y-1" style={{ borderTop: '1px solid var(--divider)' }}>
        {/* Who is signed in, and the way out — without the detour over the settings. */}
        {!sidebarCollapsed && <SessionMenu variant="sidebar" />}
        {syncStatus !== null && !sidebarCollapsed && (
          <div
            className="px-3 py-2 text-[11px] font-mono truncate"
            style={{ color: syncStatus.lastResult === 'ok' ? 'var(--text-muted)' : '#f87171' }}
            title={syncStatus.error ?? syncStatus.conflict ?? syncStatus.lastPushAt ?? undefined}
          >
            git: {syncStatus.branch} · {syncStatus.lastResult}
            {reason !== undefined && ` · ${reason}`}
          </div>
        )}

        {/* Theme cycle */}
        <button
          onClick={cycle}
          className={cn(
            'w-full flex items-center rounded-xl py-2.5 font-medium transition-all duration-150 text-left',
            sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
          )}
          style={{ color: 'var(--nav-item-text)' }}
          onMouseEnter={(e) => (e.currentTarget as HTMLElement).style.background = 'var(--nav-item-hover)'}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
          title={
            theme === 'light'    ? 'Switch to dark'
            : theme === 'dark'   ? 'Switch to forest'
            : theme === 'forest' ? 'Switch to desert'
            : theme === 'desert' ? 'Switch to mountain'
            : 'Switch to light'
          }
        >
          {theme === 'light'    && <Moon         size={18} strokeWidth={1.6} />}
          {theme === 'dark'     && <TreePine     size={18} strokeWidth={1.6} />}
          {theme === 'forest'   && <Sunset       size={18} strokeWidth={1.6} />}
          {theme === 'desert'   && <MountainSnow size={18} strokeWidth={1.6} />}
          {theme === 'mountain' && <Sun          size={18} strokeWidth={1.6} />}
          {!sidebarCollapsed && <span className="flex-1 text-[14px]">
            {theme === 'light'    ? 'Dark mode'
             : theme === 'dark'   ? 'Forest mode'
             : theme === 'forest' ? 'Desert mode'
             : theme === 'desert' ? 'Mountain mode'
             : 'Light mode'}
          </span>}
        </button>
      </div>

    </aside>
  )
}
