'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'

import type { GitHubRepository } from '@/lib/github/repos'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function subscribeToReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function reducedMotionSnapshot(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function ConnectPage() {
  const [repositories, setRepositories] = useState<GitHubRepository[]>([])
  const [loading, setLoading] = useState(true)
  const [needsGitHub, setNeedsGitHub] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const pollRef = useRef<number | null>(null)
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, reducedMotionSnapshot, () => false)

  const spinnerClass = reducedMotion
    ? 'border-[var(--accent)]'
    : 'border-[var(--accent)] border-t-transparent animate-spin motion-reduce:animate-none'
  const stageWaiting = stage !== 'done' && stage !== 'failed'
  const stageSpinnerClass = reducedMotion || !stageWaiting
    ? 'border-[var(--accent)]'
    : spinnerClass

  useEffect(() => {
    let active = true
    async function load() {
      const response = await fetch('/api/github/repos')
      if (!active) return
      setLoading(false)
      if (response.status === 401) {
        setSignedOut(true)
        return
      }
      if (response.status === 409) {
        setNeedsGitHub(true)
        return
      }
      if (!response.ok) {
        setError('Could not load repositories')
        return
      }
      const body: unknown = await response.json()
      if (Array.isArray(body)) setRepositories(body)
    }
    void load()
    return () => { active = false }
  }, [])

  useEffect(() => () => {
    if (pollRef.current !== null) window.clearInterval(pollRef.current)
  }, [])

  async function connect(repoId: number) {
    if (pollRef.current !== null) window.clearInterval(pollRef.current)
    setSelectedId(repoId)
    setError(null)
    setStage('queued')

    const response = await fetch('/api/github/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoId }),
    })
    if (!response.ok) {
      setError('Could not start the connection')
      return
    }

    pollRef.current = window.setInterval(async () => {
      const statusResponse = await fetch('/api/github/connect/status')
      if (!statusResponse.ok) {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        setError('Could not read the connection status')
        return
      }
      const status: unknown = await statusResponse.json()
      const current = isRecord(status) && typeof status.stage === 'string'
        ? status.stage
        : 'failed'
      setStage(current)
      setWarning(isRecord(status) && typeof status.warning === 'string' ? status.warning : null)
      if (current === 'done' || current === 'failed') {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        if (current === 'failed') {
          const message = isRecord(status) && typeof status.error === 'string' && status.error !== ''
            ? status.error
            : 'Connection failed'
          setError(message)
        }
      }
    }, 500)
  }

  return (
    <main className="max-w-5xl">
      <h1 className="text-[24px] font-semibold mb-2">Connect a repository</h1>
      <p className="text-[14px] mb-8 opacity-70">
        Pick the GitHub repository that will hold your four workspaces.
      </p>

      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <section aria-label="Repositories">
      {loading && (
        <p role="status" className="flex items-center gap-2 text-[14px]">
          <span aria-hidden="true" className={`w-5 h-5 border-2 rounded-full ${spinnerClass}`} />
          Loading projects…
        </p>
      )}

      {signedOut && <Link href="/">Sign in again</Link>}

      {needsGitHub && (
        <a
          href="/api/auth/github"
          className="inline-block rounded-xl px-5 py-3 text-[14px] font-medium"
          style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
        >
          Authorize GitHub
        </a>
      )}

      {!loading && !needsGitHub && repositories.map((repository) => (
        <button
          key={repository.id}
          type="button"
          onClick={() => { void connect(repository.id) }}
          aria-pressed={selectedId === repository.id}
          className={`block w-full text-left rounded-xl px-4 py-3 mb-2 transition-opacity hover:opacity-80 ${
            selectedId === repository.id ? 'ring-2 ring-[var(--accent)]' : ''
          }`}
          style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
        >
          <span className="block text-[15px] font-medium">{repository.name}</span>
          <span className="block text-[13px] opacity-70">{repository.fullName}</span>
        </button>
      ))}

        </section>

        <aside
          aria-label="Connection status"
          className="rounded-xl p-4 h-fit"
          style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
        >
          {stage === null && error === null && (
            <p className="text-[13px] opacity-70">Select a repository to connect.</p>
          )}
          {stage !== null && (
        <div role="status" aria-label={`Stage: ${stage}`} className="flex flex-col gap-2 text-[14px]">
          <span aria-hidden="true" className={`w-5 h-5 border-2 rounded-full ${stageSpinnerClass}`} />
          <span>{`Stage: ${stage}`}</span>
          {error !== null && (
            <span role="alert" className="text-[13px] break-words" style={{ color: 'var(--error)' }}>
              {error}
            </span>
          )}
          {warning !== null && (
            <span role="status" className="text-[13px] break-words" style={{ color: 'var(--text-muted)' }}>
              {warning}
            </span>
          )}
          {error !== null && selectedId !== null && (
            <button
              type="button"
              onClick={() => { void connect(selectedId) }}
              className="rounded-xl px-3 py-1.5 text-[13px]"
              style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
            >
              Retry
            </button>
          )}
        </div>
      )}

          {stage === null && error !== null && (
        <div role="alert">
          <p className="text-[14px]">{error}</p>
          {selectedId !== null && (
            <button
              type="button"
              onClick={() => { void connect(selectedId) }}
              className="rounded-xl px-4 py-2 text-[14px]"
              style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
            >
              Retry
            </button>
          )}
        </div>
          )}
        </aside>
      </div>
    </main>
  )
}
