'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'

import { LEGACY_BOARD_ROOT, WORKSPACE_DIR } from '@/lib/board'
import type { ConnectStage, ConnectStatus } from '@/lib/git/connect'
import type { SyncStatus } from '@/lib/git/sync'

const CONNECT_STAGES: readonly ConnectStage[] = [
  'idle', 'cloning', 'listing', 'preparing', 'publishing', 'done', 'failed',
]
/**
 * The workspace is ready when the folder of the app sits in the root of the
 * repository. A workspace of the old layout is still valid until it is
 * migrated on the next connect.
 */
const WORKSPACE_FOLDERS = [WORKSPACE_DIR, LEGACY_BOARD_ROOT] as const
const LOADING_STEPS = ['connected', 'listed', 'folders ready', 'ready'] as const

type Listing = { entries: Array<{ path: string; type: string }> }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isConnectStatus(value: unknown): value is ConnectStatus {
  if (!isRecord(value) || typeof value.stage !== 'string') return false
  if (!CONNECT_STAGES.some((stage) => stage === value.stage)) return false
  if ('error' in value && typeof value.error !== 'string') return false
  if ('warning' in value && typeof value.warning !== 'string') return false
  if ('project' in value && typeof value.project !== 'string') return false
  return true
}

function isSyncStatus(value: unknown): value is SyncStatus {
  if (!isRecord(value)) return false
  if (!('repoPath' in value) || typeof value.repoPath !== 'string') return false
  if (!('branch' in value) || typeof value.branch !== 'string') return false
  if (!('ahead' in value) || typeof value.ahead !== 'number') return false
  if (!('lastPushAt' in value)) return false
  if (value.lastPushAt !== null && typeof value.lastPushAt !== 'string') return false
  if (!('lastResult' in value)) return false
  if (value.lastResult !== 'ok' && value.lastResult !== 'failed' && value.lastResult !== 'conflict') return false
  if ('conflict' in value && typeof value.conflict !== 'string') return false
  if ('error' in value && typeof value.error !== 'string') return false
  return true
}

function isListing(value: unknown): value is Listing {
  if (!isRecord(value) || !Array.isArray(value.entries)) return false
  return value.entries.every((entry) =>
    isRecord(entry) && typeof entry.path === 'string' && typeof entry.type === 'string'
  )
}

function subscribeToReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function reducedMotionSnapshot(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export function WorkspaceGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const publicPage = pathname === '/' || pathname === '/connect'
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [repoName, setRepoName] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null)
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, reducedMotionSnapshot, () => false)

  useEffect(() => {
    if (publicPage) return

    const controller = new AbortController()

    async function loadConnectStatus() {
      try {
        const response = await fetch('/api/github/connect/status', { signal: controller.signal })
        if (!response.ok || controller.signal.aborted) return
        const payload: unknown = await response.json()
        if (controller.signal.aborted || !isConnectStatus(payload)) return
        if (payload.project !== undefined) setRepoName(payload.project)
        if (payload.stage === 'done') setProgress((current) => Math.max(current, 1))
      } catch {
      }
    }

    async function loadSyncStatus() {
      try {
        const response = await fetch('/api/git/status', { signal: controller.signal })
        if (!response.ok || controller.signal.aborted) return
        const payload: unknown = await response.json()
        if (!controller.signal.aborted && isSyncStatus(payload)) setSyncStatus(payload)
      } catch {
      }
    }

    async function validateWorkspace() {
      try {
        const response = await fetch('/api/fs/file-explorer?path=', { signal: controller.signal })
        let payload: unknown = null
        try {
          payload = await response.json()
        } catch {
          // A redirect to the landing page is HTML, not a workspace error.
        }
        if (!response.ok) {
          const message = isRecord(payload) && typeof payload.error === 'string'
            ? payload.error
            : 'Failed to validate workspace'
          if (!controller.signal.aborted) setError(message)
          return
        }
        if (controller.signal.aborted) return
        if (!isListing(payload)) {
          setError('Invalid workspace listing')
          return
        }

        const paths = new Set(payload.entries.map((entry) => entry.path))
        setProgress((current) => Math.max(current, 1))
        await nextPaint()
        if (controller.signal.aborted) return
        setProgress((current) => Math.max(current, 2))
        await nextPaint()
        if (controller.signal.aborted) return
        if (WORKSPACE_FOLDERS.some((folder) => paths.has(folder))) {
          setProgress((current) => Math.max(current, 3))
          await nextPaint()
        }
        if (controller.signal.aborted) return
        setProgress(4)
      } catch (err) {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Failed to connect to workspace')
      }
    }

    void loadConnectStatus()
    void loadSyncStatus()
    void validateWorkspace()
    return () => controller.abort()
  }, [publicPage])

  if (error !== null) {
    // A sign-in that ended is the one error a new sign-in can fix.
    const signInEnded = error.includes('sign in again')
    return (
      <div className="flex items-center justify-center h-screen bg-[var(--bg-base)]">
        <div className="max-w-md mx-auto p-6 text-center">
          <div
            className="w-16 h-16 rounded-full mx-auto mb-6 flex items-center justify-center"
            style={{ background: 'var(--error-muted)' }}
          >
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--error)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h1
            className="text-[20px] font-semibold mb-3"
            style={{ color: 'var(--text-primary)' }}
          >
            GitLab Token Expired
          </h1>
          <p
            className="text-[14px] mb-6 whitespace-pre-line"
            style={{ color: 'var(--text-secondary)' }}
          >
            {error}
          </p>
          {signInEnded && (
            <a
              href="/api/auth/github"
              className="inline-block rounded-xl px-5 py-3 text-[14px] font-medium mb-6"
              style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
            >
              Login
            </a>
          )}
          <div
            className="rounded-xl p-4 text-left"
            style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
          >
            <p className="text-[12px] font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
              GitHub connection
            </p>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Sign in with GitHub, grant repository access, and choose a repository on the connect page.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (publicPage || progress === LOADING_STEPS.length) return <>{children}</>

  const spinnerClass = reducedMotion
    ? 'border-[var(--accent)]'
    : 'border-[var(--accent)] border-t-transparent animate-spin motion-reduce:animate-none'

  return (
    <div className="flex items-center justify-center h-screen bg-[var(--bg-base)]">
      <div role="status" aria-label="Preparing workspace" className="w-full max-w-sm px-6 text-center">
        <div
          aria-hidden="true"
          className={`w-8 h-8 border-2 rounded-full mx-auto mb-4 ${spinnerClass}`}
        />
        <p className="text-[14px]" style={{ color: 'var(--text-muted)' }}>
          {repoName === null ? 'Checking workspace…' : `Preparing ${repoName}…`}
        </p>
        {syncStatus !== null && (
          <p className="text-[11px] mt-1 font-mono" style={{ color: 'var(--text-muted)' }}>
            {`git: ${syncStatus.branch} · ${syncStatus.lastResult}`}
          </p>
        )}
        <div
          role="progressbar"
          aria-label="Workspace loading progress"
          aria-valuemin={0}
          aria-valuemax={LOADING_STEPS.length}
          aria-valuenow={progress}
          className="h-1.5 rounded-full overflow-hidden mt-6 mb-4"
          style={{ background: 'var(--progress-track)' }}
        >
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
            style={{ width: `${progress * 25}%`, background: 'var(--accent)' }}
          />
        </div>
        <ol className="space-y-1 text-left">
          {LOADING_STEPS.map((label, index) => {
            const done = index < progress
            return (
              <li
                key={label}
                className={`flex items-center gap-2 text-[12px] ${done ? 'animate-fade-in-up motion-reduce:animate-none' : ''}`}
                style={{ color: done ? 'var(--success)' : 'var(--text-muted)' }}
              >
                <span aria-hidden="true">{done ? '✓' : '○'}</span>
                {label}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
