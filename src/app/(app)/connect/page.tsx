'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'

import type { GitLabProject } from '@/lib/auth/gitlab'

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
  const [projects, setProjects] = useState<GitLabProject[]>([])
  const [loading, setLoading] = useState(true)
  const [needsGitLab, setNeedsGitLab] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<string | null>(null)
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
      const response = await fetch('/api/gitlab/projects')
      if (!active) return
      setLoading(false)
      if (response.status === 401) {
        setSignedOut(true)
        return
      }
      if (response.status === 409) {
        setNeedsGitLab(true)
        return
      }
      if (!response.ok) {
        setError('Could not load projects')
        return
      }
      const body: unknown = await response.json()
      if (Array.isArray(body)) setProjects(body)
    }
    void load()
    return () => { active = false }
  }, [])

  useEffect(() => () => {
    if (pollRef.current !== null) window.clearInterval(pollRef.current)
  }, [])

  async function connect(projectId: number) {
    if (pollRef.current !== null) window.clearInterval(pollRef.current)
    setSelectedId(projectId)
    setError(null)
    setStage('queued')

    const response = await fetch('/api/gitlab/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId }),
    })
    if (!response.ok) {
      setError('Could not start the connection')
      return
    }

    pollRef.current = window.setInterval(async () => {
      const statusResponse = await fetch('/api/gitlab/connect/status')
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
      if (current === 'done' || current === 'failed') {
        if (pollRef.current !== null) window.clearInterval(pollRef.current)
        if (current === 'failed') setError('Connection failed')
      }
    }, 500)
  }

  return (
    <main className="max-w-3xl">
      <h1 className="text-[24px] font-semibold mb-2">Connect a repository</h1>
      <p className="text-[14px] mb-8 opacity-70">
        Pick the GitLab project that will hold your four workspaces.
      </p>

      {loading && (
        <p role="status" className="flex items-center gap-2 text-[14px]">
          <span aria-hidden="true" className={`w-5 h-5 border-2 rounded-full ${spinnerClass}`} />
          Loading projects…
        </p>
      )}

      {signedOut && <Link href="/">Sign in again</Link>}

      {needsGitLab && (
        <a
          href="/api/auth/gitlab"
          className="inline-block rounded-xl px-5 py-3 text-[14px] font-medium"
          style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
        >
          Connect GitLab
        </a>
      )}

      {!loading && !needsGitLab && projects.map((project) => (
        <button
          key={project.id}
          type="button"
          onClick={() => { void connect(project.id) }}
          className="block w-full text-left rounded-xl px-4 py-3 mb-2"
          style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
        >
          <span className="block text-[15px] font-medium">{project.name}</span>
          <span className="block text-[13px] opacity-70">{project.path_with_namespace}</span>
        </button>
      ))}

      {stage !== null && (
        <div role="status" aria-label={`Stage: ${stage}`} className="flex items-center gap-2 text-[14px] mt-6">
          <span aria-hidden="true" className={`w-5 h-5 border-2 rounded-full ${stageSpinnerClass}`} />
          <span>{`Stage: ${stage}`}</span>
        </div>
      )}

      {error !== null && (
        <div role="alert" className="mt-6">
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
    </main>
  )
}
