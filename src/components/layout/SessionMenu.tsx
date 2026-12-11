'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

import { reloadToStartPage } from '@/lib/reload'

/**
 * The state of the app session, as the browser sees it.
 *
 * `checking` is a real state: while the session is read, the app must not show the
 * sign-in button. A user that still has the cookie would read it as a lost session.
 */
export type SessionState = 'checking' | 'signed-in' | 'signed-out' | 'error'

export interface SessionUser {
  login: string
  name?: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readUser(payload: unknown): SessionUser | null {
  if (!isRecord(payload)) return null
  const user = payload.user
  if (!isRecord(user)) return null
  if (typeof user.login !== 'string' || user.login === '') return null
  const name = typeof user.name === 'string' ? user.name : null
  return { login: user.login, name }
}

/**
 * The session of the browser.
 *
 * `GET /api/me` answers with the live session. Only a **401** means "there is no
 * session" — every other answer is an error of the server and must not show the
 * sign-in button.
 */
export function useSession(): {
  state: SessionState
  user: SessionUser | null
  reload: () => void
} {
  const [state, setState] = useState<SessionState>('checking')
  const [user, setUser] = useState<SessionUser | null>(null)

  const reload = useCallback(() => {
    let active = true
    async function load() {
      setState('checking')
      try {
        const response = await fetch('/api/me', { cache: 'no-store' })
        if (!active) return
        if (response.status === 401) {
          setUser(null)
          setState('signed-out')
          return
        }
        if (!response.ok) {
          setState('error')
          return
        }
        const payload: unknown = await response.json()
        if (!active) return
        const found = readUser(payload)
        if (found === null) {
          setState('signed-out')
          return
        }
        setUser(found)
        setState('signed-in')
      } catch {
        if (active) setState('error')
      }
    }
    void load()
    return () => { active = false }
  }, [])

  useEffect(() => reload(), [reload])

  return { state, user, reload }
}

async function logOut(): Promise<void> {
  await fetch('/api/logout', {
    method: 'POST',
    headers: { Accept: 'application/json' },
  })
  // The cookie is gone: the start page shows the sign-in button again.
  reloadToStartPage()
}

/**
 * The sign-in state of the start page and of the workspace chrome.
 *
 * The landing is a server component, so the session is read in this client
 * component and the static content of the landing stays server-rendered.
 */
export function SessionMenu({ variant }: { variant: 'landing' | 'sidebar' }) {
  const { state, user, reload } = useSession()
  const [busy, setBusy] = useState(false)

  if (variant === 'landing') {
    if (state === 'checking') {
      return (
        <p role="status" className="mb-8 text-[14px]" style={{ color: 'var(--text-muted)' }}>
          Checking the session…
        </p>
      )
    }

    if (state === 'error') {
      return (
        <div className="mb-8">
          <p role="alert" className="text-[14px]" style={{ color: 'var(--error)' }}>
            The session could not be checked.
          </p>
          <button
            type="button"
            onClick={reload}
            className="mt-2 inline-block rounded-xl px-4 py-2 text-[14px]"
            style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
          >
            Try again
          </button>
        </div>
      )
    }

    if (state === 'signed-out') {
      return (
        <a
          href="/api/auth/github"
          className="inline-block rounded-xl px-5 py-3 text-[14px] font-medium mb-8"
          style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
        >
          Sign in with GitHub
        </a>
      )
    }

    return (
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <Link
          href="/inbox"
          className="inline-block rounded-xl px-5 py-3 text-[14px] font-medium"
          style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
        >
          Open the workspace
        </Link>
        <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
          Signed in as {user?.name ?? user?.login}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void logOut()
          }}
          className="rounded-xl px-4 py-3 text-[14px]"
          style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
        >
          Log out
        </button>
      </div>
    )
  }

  // The sidebar of the workspace.
  if (state === 'checking') return null

  if (state === 'error') {
    return (
      <button
        type="button"
        onClick={reload}
        className="w-full rounded-xl px-3 py-2 text-left text-[12px]"
        style={{ color: 'var(--error)' }}
      >
        The session could not be checked — try again
      </button>
    )
  }

  if (state === 'signed-out') {
    // The workspace needs a session. A signed-out user never reaches this bar:
    // the proxy sends them to the start page, where the sign-in button is.
    return null
  }

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-1">
      <span
        className="truncate text-[12px]"
        style={{ color: 'var(--text-muted)' }}
        title={user?.login}
      >
        {user?.login}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void logOut()
        }}
        className="shrink-0 rounded-lg px-2 py-1 text-[11px]"
        style={{ color: 'var(--text-muted)', border: '1px solid var(--divider)' }}
      >
        Log out
      </button>
    </div>
  )
}
