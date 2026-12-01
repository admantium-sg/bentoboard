'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { SyncStatus } from '@/lib/git/sync'
import { useBentoStore } from '@/lib/store'
import { useThemeStore } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { DEDICATED_VIEW_FOLDERS, folderHref, folderLabel, isDedicatedView } from '@/lib/workspace-links'
import { BOARD_ROOT } from '@/lib/board'
import {
  FolderOpen,
  FolderTree,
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

const VIEW_ICONS: Record<string, ReactNode> = {
  projects: <LayoutDashboard size={18} strokeWidth={1.6} />,
  files: <FolderTree size={18} strokeWidth={1.6} />,
  inbox: <Inbox size={18} strokeWidth={1.6} />,
  skills: <GraduationCap size={18} strokeWidth={1.6} />,
  research: <FlaskConical size={18} strokeWidth={1.6} />,
}

function iconFor(name: string): ReactNode {
  return VIEW_ICONS[name] ?? <FolderOpen size={18} strokeWidth={1.6} />
}

function MenuLink({
  href,
  active,
  icon,
  children,
}: {
  href: string
  active: boolean
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition-all duration-150"
      style={{
        background: active ? 'var(--nav-item-active)' : 'transparent',
        color: active ? 'var(--nav-item-active-text)' : 'var(--nav-item-text)',
      }}
      onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--nav-item-hover)' }}
      onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
    >
      {icon}
      <span className="flex-1 text-[14px]">{children}</span>
    </Link>
  )
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[11px] font-medium uppercase tracking-wider block px-3" style={{ color: 'var(--nav-section-label)' }}>
      {children}
    </span>
  )
}

function isSyncStatus(value: unknown): value is SyncStatus {
  if (typeof value !== 'object' || value === null) return false
  if (!('repoPath' in value) || !('branch' in value) || !('ahead' in value)) return false
  if (!('lastPushAt' in value) || !('lastResult' in value)) return false
  if ('conflict' in value && typeof value.conflict !== 'string') return false

  return typeof value.repoPath === 'string' &&
    typeof value.branch === 'string' &&
    typeof value.ahead === 'number' &&
    (value.lastPushAt === null || typeof value.lastPushAt === 'string') &&
    (value.lastResult === 'ok' || value.lastResult === 'failed' || value.lastResult === 'conflict')
}

export function Sidebar() {
  const pathname = usePathname()
  const { sidebarCollapsed, setSidebarCollapsed, projects, setSelectedProject } = useBentoStore()
  const { theme, cycle } = useThemeStore()
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null)
  const [folders, setFolders] = useState<string[]>([])

  useEffect(() => {
    const controller = new AbortController()

    async function loadFolders() {
      try {
        const response = await fetch('/api/fs/ls?path=', { signal: controller.signal })
        if (!response.ok) return
        const payload: unknown = await response.json()
        if (controller.signal.aborted) return
        if (typeof payload !== 'object' || payload === null) return
        const entries = (payload as { entries?: unknown }).entries
        if (!Array.isArray(entries)) return
        setFolders(entries
          .filter((entry): entry is { path: string; type: string } =>
            typeof entry === 'object' && entry !== null &&
            'path' in entry && typeof entry.path === 'string' &&
            'type' in entry && entry.type === 'directory'
          )
          .map((entry) => entry.path))
      } catch {
        // The workspace is not readable yet; the menu keeps the boards link.
      }
    }

    void loadFolders()
    return () => controller.abort()
  }, [])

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

  // The folder the user is looking at, read from the address bar.
  const currentFolder = (() => {
    const workspaceMatch = pathname.match(/^\/workspace\/([^\/]+)/)
    if (workspaceMatch) return workspaceMatch[1]
    if (pathname === '/inbox' || pathname.startsWith('/inbox/')) return 'inbox'
    if (pathname === '/research' || pathname.startsWith('/research/')) return 'research'
    if (pathname === '/skills' || pathname.startsWith('/skills/')) return 'skills'
    if (pathname.startsWith('/projects')) return BOARD_ROOT
    if (pathname.startsWith('/files')) return 'repository'
    return null
  })()

  const isDark = theme === 'dark'
  const isForest = theme === 'forest'
  const isDesert = theme === 'desert'
  const isMountain = theme === 'mountain'

  // Folders with a dedicated view of their own; the rest open in the file browser.
  const dedicatedFolders = DEDICATED_VIEW_FOLDERS.filter((folder) => folders.includes(folder))
  const otherFolders = folders.filter((folder) => folder !== BOARD_ROOT && !isDedicatedView(folder))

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
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {/* Workspace context: the folder the user is looking at */}
        {!sidebarCollapsed && (
          <div className="px-3 pb-1">
            <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--nav-section-label)' }}>
              Workspace
            </div>
            <div className="text-[13px] truncate" style={{ color: 'var(--text-muted)' }}>
              {currentFolder === null ? 'None selected' : folderLabel(currentFolder)}
            </div>
          </div>
        )}

        {/* Divider */}
        {!sidebarCollapsed && (
          <div className="h-px mx-2 my-3" style={{ background: 'var(--divider)' }} />
        )}

        {/* Main entries: the board and the file browser */}
        <MenuLink href="/projects" active={pathname.startsWith('/projects')} icon={iconFor('projects')}>
          Projects
        </MenuLink>
        <MenuLink href="/files" active={pathname.startsWith('/files')} icon={iconFor('files')}>
          Files
        </MenuLink>

        {/* Divider */}
        {!sidebarCollapsed && (
          <div className="h-px mx-2 my-3" style={{ background: 'var(--divider)' }} />
        )}

        {/* Dedicated views: folders with a view of their own */}
        {!sidebarCollapsed && dedicatedFolders.length > 0 && (
          <>
            <SectionLabel>Dedicated views</SectionLabel>
            {dedicatedFolders.map((folder) => {
              const href = folderHref(folder)
              const isActive = pathname === href || pathname.startsWith(`${href}/`)
              return (
                <MenuLink key={folder} href={href} active={isActive} icon={iconFor(folder)}>
                  {folderLabel(folder)}
                </MenuLink>
              )
            })}
          </>
        )}

        {/* Remaining folders open in the file browser */}
        {!sidebarCollapsed && otherFolders.length > 0 && (
          <>
            {!sidebarCollapsed && <div className="h-px mx-2 my-3" style={{ background: 'var(--divider)' }} />}
            <SectionLabel>Folders</SectionLabel>
            {otherFolders.map((folder) => {
              const href = folderHref(folder)
              const isActive = pathname === href || pathname.startsWith(`${href}/`)
              return (
                <MenuLink key={folder} href={href} active={isActive} icon={iconFor(folder)}>
                  {folderLabel(folder)}
                </MenuLink>
              )
            })}
          </>
        )}

        {/* Divider */}
        {!sidebarCollapsed && (
          <div className="h-px mx-2 my-3" style={{ background: 'var(--divider)' }} />
        )}

        {/* Projects section */}
        {!sidebarCollapsed && projects.length > 0 && (
          <>
            <SectionLabel>Boards</SectionLabel>
            {projects.map((project) => {
              const href = `/projects/${project.slug}`
              const isActive = pathname === href

              return (
                <Link
                  key={project.slug}
                  href={href}
                  onClick={() => setSelectedProject(project.slug)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 transition-all duration-150"
                  style={{
                    background: isActive ? 'var(--nav-item-active)' : 'transparent',
                    color: isActive ? 'var(--nav-item-active-text)' : 'var(--nav-item-text)',
                  }}
                  onMouseEnter={(e) => { if (!isActive) (e.currentTarget as HTMLElement).style.background = 'var(--nav-item-hover)' }}
                  onMouseLeave={(e) => { if (!isActive) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                >
                  <FolderOpen size={16} strokeWidth={1.5} />
                  <span className="flex-1 min-w-0">
                    <span className="text-[13px] font-medium block truncate">{project.name}</span>
                    <span className="text-[11px] font-mono truncate block" style={{ color: 'var(--text-muted)' }}>{project.slug}</span>
                  </span>
                </Link>
              )
            })}
          </>
        )}

        {/* Divider */}
        {!sidebarCollapsed && (
          <div className="h-px mx-2 my-3" style={{ background: 'var(--divider)' }} />
        )}

        {/* Bottom sections */}
        <Link
          href="/settings"
          className={cn(
            'flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition-all duration-150',
            sidebarCollapsed ? 'justify-center px-0' : ''
          )}
          style={{
            background: pathname === '/settings' ? 'var(--nav-item-active)' : 'transparent',
            color: pathname === '/settings' ? 'var(--nav-item-active-text)' : 'var(--nav-item-text)',
          }}
          onMouseEnter={(e) => { if (pathname !== '/settings') (e.currentTarget as HTMLElement).style.background = 'var(--nav-item-hover)' }}
          onMouseLeave={(e) => { if (pathname !== '/settings') (e.currentTarget as HTMLElement).style.background = 'transparent' }}
        >
          <Settings size={18} strokeWidth={1.6} />
          {!sidebarCollapsed && <span className="flex-1 text-[14px]">Settings</span>}
        </Link>

        {/* Collapse toggle */}
        <button
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition-all duration-150"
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
        {syncStatus !== null && !sidebarCollapsed && (
          <div
            className="px-3 py-2 text-[11px] font-mono truncate"
            style={{ color: syncStatus.lastResult === 'ok' ? 'var(--text-muted)' : '#f87171' }}
            title={syncStatus.conflict ?? syncStatus.lastPushAt ?? undefined}
          >
            git: {syncStatus.branch} · {syncStatus.lastResult}
          </div>
        )}

        {/* Theme cycle */}
        <button
          onClick={cycle}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition-all duration-150"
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
