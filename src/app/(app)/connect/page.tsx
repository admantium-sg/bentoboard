'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'

import type { GitHubRepository } from '@/lib/github/repos'
import { reloadToWorkspace } from '@/lib/reload'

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

/** The wording of a server stage. `queued` has none — the spinner says enough. */
const STAGE_LABELS: Record<string, string> = {
  idle: 'No connection is running',
  cloning: 'Cloning the repository',
  listing: 'Reading the repository',
  preparing: 'Preparing the workspace',
  publishing: 'Publishing the first commit',
  done: 'Connected',
}

export default function ConnectPage() {
  const [repositories, setRepositories] = useState<GitHubRepository[]>([])
  const [loading, setLoading] = useState(true)
  const [needsGitHub, setNeedsGitHub] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [countdown, setCountdown] = useState<number | null>(null)
  const pollRef = useRef<number | null>(null)
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, reducedMotionSnapshot, () => false)

  const spinnerClass = reducedMotion
    ? 'border-[var(--accent)]'
    : 'border-[var(--accent)] border-t-transparent animate-spin motion-reduce:animate-none'
  const stageWaiting = stage !== 'done' && stage !== 'failed' && stage !== 'idle'
  const stageSpinnerClass = reducedMotion || !stageWaiting
    ? 'border-[var(--accent)]'
    : spinnerClass
  const stageLabel = stage !== null ? STAGE_LABELS[stage] : undefined
  // A connection runs until it fails; the other rows step back while it does.
  const connecting = stage !== null && stage !== 'failed' && stage !== 'idle'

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
        setLoadError('Could not load repositories')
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

  // The countdown runs after the connection succeeded.
  useEffect(() => {
    if (countdown === null) return
    if (countdown <= 0) {
      reloadToWorkspace()
      return
    }
    const timer = window.setTimeout(() => {
      setCountdown((current) => (current === null ? null : current - 1))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [countdown])

  async function connect(repoId: number) {
    if (pollRef.current !== null) window.clearInterval(pollRef.current)
    setSelectedId(repoId)
    setError(null)
    setWarning(null)
    setCountdown(null)
    setStage('queued')

    const response = await fetch('/api/github/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoId }),
    })
    if (!response.ok) {
      setStage('failed')
      setError('Could not start the connection')
      return
    }

    pollRef.current = window.setInterval(async () => {
      const statusResponse = await fetch('/api/github/connect/status')
      if (!statusResponse.ok) {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        setStage('failed')
        setError('Could not read the connection status')
        return
      }
      const status: unknown = await statusResponse.json()
      // A stage the server does not know is no failure: the job is simply not there.
      const current = isRecord(status) && typeof status.stage === 'string'
        ? status.stage
        : 'idle'
      setStage(current)
      setWarning(isRecord(status) && typeof status.warning === 'string' ? status.warning : null)
      if (current === 'done' || current === 'failed' || current === 'idle') {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        if (current === 'done') setCountdown(3)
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
    <main className="max-w-3xl">
      <h1 className="text-[24px] font-semibold mb-2">Connect a repository</h1>

      <section aria-label="Repositories">
        <p className="text-[14px] mb-4 opacity-70">
          One repository holds all your workspaces. Choose it below — BentoBoard clones it and adds
          the folder <code className="mx-1">bentoboard/</code> with
          <code className="mx-1">projects/</code>,
          <code className="mx-1">research/</code>,
          <code className="mx-1">inbox/</code> and
          <code className="mx-1">skills/</code> in it. The rest of the repository stays yours.
        </p>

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

      {loadError !== null && (
        <p role="alert" className="text-[14px]" style={{ color: 'var(--error)' }}>
          {loadError}
        </p>
      )}

      {!loading && !needsGitHub && repositories.map((repository) => {
        const selected = selectedId === repository.id
        const dimmed = connecting && !selected
        return (
          <div
            key={repository.id}
            className={`mb-2 rounded-xl transition-colors ${
              selected ? 'ring-2 ring-[var(--accent)]' : ''
            } ${dimmed ? 'opacity-40' : ''}`}
            style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => { void connect(repository.id) }}
              aria-pressed={selected}
              disabled={dimmed}
              className="block w-full text-left rounded-xl px-4 py-3 transition-colors hover:bg-[var(--glass-bg-hover)] disabled:cursor-not-allowed"
            >
              <span className="block text-[15px] font-medium">{repository.name}</span>
              <span className="block text-[13px] opacity-70">{repository.fullName}</span>
            </button>

            {selected && stage !== null && (
              /* The progress block is a fixed two-column grid: the spinner sits in a
                 narrow first column that starts at the left edge of the repository
                 name, and the stage label, the countdown, the error text and the
                 retry control share one left-aligned text column. */
              <div
                className="px-4 pb-3 grid items-start gap-x-2 gap-y-2 text-[14px]"
                style={{ gridTemplateColumns: '1.25rem minmax(0, 1fr)' }}
              >
                {stage !== 'failed' && (
                  /* The status spans both columns: the spinner sits in the narrow
                     first column, the label right behind it. The distance from the
                     spinner to the label is the same as the distance from the first
                     to the second column, so the label shares the left edge of the
                     countdown, the error text and the retry control below. */
                  <div
                    role="status"
                    aria-label={stageLabel ?? 'Connecting'}
                    className="col-span-2 flex items-center gap-2"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 border-2 rounded-full shrink-0 ${stageSpinnerClass}`}
                    />
                    <span>{stageLabel}</span>
                  </div>
                )}
                {countdown !== null && (
                  <>
                    <span aria-hidden="true" />
                    <span
                      role="status"
                      aria-label="Reloading app"
                      className="flex items-baseline gap-1.5"
                    >
                      <span>Reloading app</span>
                      {countdown > 0 && <span aria-label={`Reloading in ${countdown} seconds`}>{countdown}</span>}
                    </span>
                  </>
                )}
                {error !== null && (
                  <>
                    <span aria-hidden="true" />
                    <span role="alert" className="text-[13px] break-words" style={{ color: 'var(--error)' }}>
                      {error}
                    </span>
                  </>
                )}
                {warning !== null && (
                  <>
                    <span aria-hidden="true" />
                    <span role="status" className="text-[13px] break-words" style={{ color: 'var(--text-muted)' }}>
                      {warning}
                    </span>
                  </>
                )}
                {error !== null && (
                  <>
                    <span aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => { void connect(repository.id) }}
                      className="justify-self-start rounded-xl px-3 py-1.5 text-[13px]"
                      style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
                    >
                      Retry
                    </button>
                  </>
                )}
                {error === null && stage === 'idle' && (
                  /* No job is running on the server: the connection was never started
                     or the server lost it. That is not a failure — the row waits for a
                     new connect. */
                  <>
                    <span aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => { void connect(repository.id) }}
                      className="justify-self-start rounded-xl px-3 py-1.5 text-[13px]"
                      style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
                    >
                      Connect
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )
      })}

      </section>
    </main>
  )
}
