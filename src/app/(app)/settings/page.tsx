'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/ui/PageHeader'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { useThemeStore } from '@/lib/theme'
import { readVersion } from '@/lib/version'
import { useBentoStore } from '@/lib/store'
import { Sun, Moon, TreePine, Sunset, MountainSnow } from 'lucide-react'

import type { GitHubRepository } from '@/lib/github/repos'

interface SectionProps {
  title: string
  children: React.ReactNode
}

function Section({ title, children }: SectionProps) {
  return (
    <div className="glass-card-flat rounded-2xl p-5 mb-4">
      <h2 className="text-[15px] font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h2>
      {children}
    </div>
  )
}

interface SyncStatus {
  branch: string
  ahead: number
  lastPushAt: string | null
  lastResult: 'ok' | 'failed' | 'conflict' | 'reset'
  conflict?: string
  /** Why the last push failed. */
  error?: string
}

interface LastCommit {
  sha: string
  author: string
  date: string
  message: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (isNaN(date.getTime())) return value
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function SettingsPage() {
  const { theme, setTheme } = useThemeStore()
  const { projects, setProjects } = useBentoStore()
  const router = useRouter()

  const [repository, setRepository] = useState('')
  const [branch, setBranch] = useState('')
  const [connected, setConnected] = useState<boolean | null>(null)
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [commit, setCommit] = useState<LastCommit | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** A note about a connection that is not running — no error, but worth a word. */
  const [notice, setNotice] = useState<string | null>(null)

  const [syncing, setSyncing] = useState(false)
  const [showRepositories, setShowRepositories] = useState(false)
  const [repositories, setRepositories] = useState<GitHubRepository[]>([])
  const [repositoriesLoading, setRepositoriesLoading] = useState(false)
  const [connectingId, setConnectingId] = useState<number | null>(null)
  const [showLogout, setShowLogout] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const pollRef = useRef<number | null>(null)

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/github/connection')
      if (!response.ok) {
        setConnected(false)
        return
      }
      const body: unknown = await response.json()
      if (!isRecord(body)) return
      setConnected(body.connected === true)
      setRepository(typeof body.repository === 'string' ? body.repository : '')
      setBranch(typeof body.branch === 'string' ? body.branch : '')
      setStatus(isRecord(body.status) ? (body.status as unknown as SyncStatus) : null)
    } catch {
      setConnected(false)
    }

    try {
      const response = await fetch('/api/git/last-commit')
      if (!response.ok) {
        setCommit(null)
        return
      }
      const body: unknown = await response.json()
      const value = isRecord(body) ? body.commit : null
      setCommit(isRecord(value) ? (value as unknown as LastCommit) : null)
    } catch {
      setCommit(null)
    }
  }, [])

  useEffect(() => {
    async function fetchProjects() {
      try {
        const res = await fetch('/api/kanban/projects')
        if (!res.ok) throw new Error('Failed to fetch projects')
        const data = await res.json()
        setProjects(data.projects || [])
      } catch (error) {
        console.error('Failed to fetch projects:', error)
      }
    }
    fetchProjects()
  }, [setProjects])

  useEffect(() => {
    let active = true
    async function refresh() {
      if (!active) return
      await load()
    }
    void refresh()
    return () => { active = false }
  }, [load])

  useEffect(() => () => {
    if (pollRef.current !== null) window.clearInterval(pollRef.current)
  }, [])

  async function sync() {
    setSyncing(true)
    setError(null)
    try {
      const response = await fetch('/api/git/sync', { method: 'POST' })
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => ({}))
        setError(isRecord(body) && typeof body.error === 'string' ? body.error : 'The sync failed')
        return
      }
      await load()
    } catch {
      setError('The sync failed')
    } finally {
      setSyncing(false)
    }
  }

  async function openRepositories() {
    setShowRepositories(true)
    setRepositoriesLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/github/repos')
      if (!response.ok) {
        setError(response.status === 409 ? 'Authorize GitHub first' : 'Could not load the repositories')
        return
      }
      const body: unknown = await response.json()
      if (Array.isArray(body)) setRepositories(body as GitHubRepository[])
    } catch {
      setError('Could not load the repositories')
    } finally {
      setRepositoriesLoading(false)
    }
  }

  async function connect(repoId: number) {
    if (pollRef.current !== null) window.clearInterval(pollRef.current)
    setConnectingId(repoId)
    setError(null)
    setNotice(null)

    const response = await fetch('/api/github/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoId }),
    })
    if (!response.ok) {
      setError('Could not start the connection')
      setConnectingId(null)
      return
    }

    pollRef.current = window.setInterval(async () => {
      const statusResponse = await fetch('/api/github/connect/status')
      if (!statusResponse.ok) {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        setError('Could not read the connection status')
        return
      }
      const body: unknown = await statusResponse.json()
      // A stage the server does not know is no failure: the job is simply not there.
      const stage = isRecord(body) && typeof body.stage === 'string' ? body.stage : 'idle'
      if (stage === 'done') {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        setConnectingId(null)
        setShowRepositories(false)
        await load()
        router.refresh()
        return
      }
      if (stage === 'failed') {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        setConnectingId(null)
        setError(isRecord(body) && typeof body.error === 'string' ? body.error : 'The connection failed')
        return
      }
      if (stage === 'idle') {
        // No job is running on the server: the connection was never started or the
        // server lost it. Nothing failed — the repository can be connected again.
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        setConnectingId(null)
        setNotice('No connection is running. Pick the repository again to connect it.')
      }
    }, 500)
  }

  async function logout() {
    setLoggingOut(true)
    setError(null)
    try {
      // The one way out: the server deletes the sessions, the token, the connection and
      // the checkout, the browser goes back to the start page.
      const response = await fetch('/api/logout', {
        method: 'POST',
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => ({}))
        setError(isRecord(body) && typeof body.error === 'string' ? body.error : 'The logout failed')
        return
      }
      setShowLogout(false)
      router.push('/')
      router.refresh()
    } catch {
      setError('The logout failed')
    } finally {
      setLoggingOut(false)
    }
  }

  const actionClass =
    'rounded-xl px-3 py-1.5 text-[13px] font-medium transition-opacity hover:opacity-80 disabled:opacity-50'
  const actionStyle = { background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }

  // The reason of the last push, named for the user.
  const reason = status === null ? null : status.error ?? status.conflict ?? null
  const signInExpired = reason !== null && reason.includes('sign in again')

  return (
    <div className="animate-fade-in max-w-2xl">
      <PageHeader title="Settings" description="Configure BentoBoard" />

      <Section title="Projects">
        <div className="space-y-1">
          {projects.map((project) => (
            <div
              key={project.slug}
              className="flex items-center gap-3 px-3 py-2 rounded-xl transition-colors"
              style={{ cursor: 'default' }}
            >
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: project.color }} />
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{project.name}</p>
                <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>{project.slug}</p>
              </div>
            </div>
          ))}
          {projects.length === 0 && (
            <p className="text-[13px] px-3 py-2" style={{ color: 'var(--text-muted)' }}>
              No projects found in the projects folder
            </p>
          )}
        </div>
      </Section>

      <Section title="Appearance">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>Theme</p>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {theme === 'light'    ? 'Light - frosted glass'
               : theme === 'dark'   ? 'Dark - obsidian + yellow'
               : theme === 'forest' ? 'Forest - lush green background'
               : theme === 'desert' ? 'Desert - arid sandstone scene'
               : theme === 'mountain' ? 'Mountain - snow and steel-blue peaks'
               : ''}
            </p>
          </div>
          {/* Five-way picker */}
          <div className="flex items-center gap-1 p-1 rounded-xl" style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border)' }}>
            {([
              { value: 'light',    icon: <Sun         size={13} strokeWidth={2} />, label: 'Light'  },
              { value: 'dark',     icon: <Moon        size={13} strokeWidth={2} />, label: 'Dark'   },
              { value: 'forest',   icon: <TreePine     size={13} strokeWidth={2} />, label: 'Forest'   },
              { value: 'desert',   icon: <Sunset       size={13} strokeWidth={2} />, label: 'Desert'   },
              { value: 'mountain', icon: <MountainSnow size={13} strokeWidth={2} />, label: 'Mountain' },
            ] as const).map((opt) => (
              <button
                key={opt.value}
                onClick={() => setTheme(opt.value)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all duration-150"
                style={{
                  background: theme === opt.value ? 'var(--tab-active-bg)' : 'transparent',
                  color: theme === opt.value ? 'var(--accent-text)' : 'var(--text-muted)',
                }}
              >
                {opt.icon}
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* The version of the build, right below the theme selector. */}
        <p className="text-[11px] font-mono mt-4" style={{ color: 'var(--text-muted)' }}>
          {readVersion().label}
        </p>
      </Section>

      <Section title="Repository">
        {connected === null && (
          <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Loading the repository…</p>
        )}

        {connected === false && (
          <div>
            <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
              No repository is connected.
            </p>
            <button
              type="button"
              onClick={() => { void openRepositories() }}
              className={`${actionClass} mt-3`}
              style={actionStyle}
            >
              Connect a repository
            </button>
          </div>
        )}

        {connected === true && (
          <div className="space-y-4">
            <div>
              <p className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                {repository || 'Unknown repository'}
              </p>
              <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                {branch || 'main'}
                {status !== null && ` · ${status.lastResult}`}
                {status !== null && status.ahead > 0 && ` · ${status.ahead} ahead`}
              </p>
              {status !== null && status.lastResult !== 'ok' && reason !== null && (
                <p className="text-[12px] mt-1" style={{ color: 'var(--text-danger, #f87171)' }}>
                  {reason}
                </p>
              )}
              {signInExpired && (
                <button
                  type="button"
                  onClick={() => { router.push('/connect') }}
                  className={`${actionClass} mt-2`}
                  style={actionStyle}
                >
                  Sign in again
                </button>
              )}
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
                Last commit
              </p>
              {commit === null ? (
                <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  No commit yet.
                </p>
              ) : (
                <>
                  <p className="text-[13px] break-words" style={{ color: 'var(--text-primary)' }}>
                    {commit.message.split('\n')[0]}
                  </p>
                  <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    {commit.author} · {formatTime(commit.date)} · {commit.sha.slice(0, 7)}
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => { void sync() }}
                disabled={syncing}
                className={actionClass}
                style={actionStyle}
              >
                {syncing ? 'Syncing…' : 'Sync'}
              </button>
              <button
                type="button"
                onClick={() => { void openRepositories() }}
                className={actionClass}
                style={actionStyle}
              >
                Change Repo
              </button>
              <button
                type="button"
                onClick={() => setShowLogout(true)}
                className={actionClass}
                style={actionStyle}
              >
                Logout
              </button>
            </div>

            {showRepositories && (
              <div>
                {repositoriesLoading && (
                  <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Loading the repositories…</p>
                )}
                {!repositoriesLoading && repositories.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { void connect(item.id) }}
                    disabled={connectingId !== null}
                    className="block w-full text-left rounded-xl px-4 py-2.5 mb-2 transition-opacity hover:opacity-80 disabled:opacity-50"
                    style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
                  >
                    <span className="block text-[14px] font-medium">
                      {connectingId === item.id ? 'Connecting…' : item.name}
                    </span>
                    <span className="block text-[12px] opacity-70">{item.fullName}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {error !== null && (
          <p role="alert" className="mt-3 text-[13px]" style={{ color: 'var(--text-danger, #f87171)' }}>
            {error}
          </p>
        )}

        {notice !== null && (
          <p role="status" className="mt-3 text-[13px] opacity-70">
            {notice}
          </p>
        )}
      </Section>

      <Dialog
        isOpen={showLogout}
        onClose={() => setShowLogout(false)}
        title="Log out"
        description={`The app forgets ${repository || 'the repository'}, deletes its checkout on the server and drops the GitHub sign-in. A new sign-in is needed afterwards.`}
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={() => setShowLogout(false)} disabled={loggingOut}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={() => { void logout() }} loading={loggingOut} disabled={loggingOut}>
            Logout
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
