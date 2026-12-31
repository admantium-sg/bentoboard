'use client'

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { useBentoStore } from '@/lib/store'
import { Button } from '@/components/ui/Button'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { ShortcutHint } from '@/components/ui/ShortcutHint'
import type { KanbanPhase, KanbanTicket } from '@/lib/types'
import { PHASES } from '@/lib/phases'
import { PHASE_CONFIG } from '@/lib/kanban-phase-config'
import { ChevronLeft, Check, RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { MarkdownView } from '@/components/markdown/MarkdownView'
import { toggleTaskLine } from '@/lib/task-list'
import { isValidHorizonName, setTicketHorizon, ticketHorizon } from '@/lib/horizon'
import { confirmDiscardOfUnsavedChanges } from '@/lib/unsaved-changes'

async function readTicketContent(project: string, ticketId: string, signal?: AbortSignal) {
  const res = await fetch(`/api/kanban/ticket/${project}/${ticketId}/content`, { signal })
  if (!res.ok) return null
  const data = await res.json()
  if (signal?.aborted) return null
  return {
    content: data.content || '',
    hash: data.hash ?? null,
    path: typeof data.path === 'string' ? data.path : null,
  }
}

export default function TicketDetailPage() {
  const params = useParams()
  const project = params.project as string
  const ticketId = (params.id as string).toUpperCase()
  const key = `${project}/${ticketId}`
  const ticket = useBentoStore((s) => s.tickets[key])
  const upsertTicket = useBentoStore((s) => s.upsertTicket)
  const moveTicketPhase = useBentoStore((s) => s.moveTicketPhase)
  const { error, showError, dismissError } = useErrorPopup()
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [markdownContent, setMarkdownContent] = useState('')
  const [documentPath, setDocumentPath] = useState<string | null>(null)
  const [savedContent, setSavedContent] = useState('')
  const [expectedHash, setExpectedHash] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [horizonNames, setHorizonNames] = useState<string[]>([])
  const [newHorizonName, setNewHorizonName] = useState('')
  const [isSavingHorizon, setIsSavingHorizon] = useState(false)
  const [isMovingPhase, setIsMovingPhase] = useState(false)
  const editorRef = useRef<HTMLTextAreaElement>(null)

  async function refreshContent(signal?: AbortSignal) {
    try {
      const data = await readTicketContent(project, ticketId, signal)
      if (!data) return
      setMarkdownContent(data.content)
      setSavedContent(data.content)
      setExpectedHash(data.hash)
      setDocumentPath(data.path)
    } catch (contentError) {
      if (!signal?.aborted) console.error('Failed to load ticket content:', contentError)
    }
  }

  useEffect(() => {
    if (!ticket) return
    const controller = new AbortController()

    async function loadContent() {
      try {
        const data = await readTicketContent(project, ticketId, controller.signal)
        if (!data || controller.signal.aborted) return
        setMarkdownContent(data.content)
        setSavedContent(data.content)
        setExpectedHash(data.hash)
        setDocumentPath(data.path)
      } catch (contentError) {
        if (!controller.signal.aborted) console.error('Failed to load ticket content:', contentError)
      }
    }

    loadContent()
    return () => controller.abort()
  }, [ticket, project, ticketId])

  useEffect(() => {
    if (!ticketId || ticket) return

    const controller = new AbortController()

    async function loadTicket() {
      setLoadError(null)
      try {
        const res = await fetch(`/api/kanban/ticket/${project}/${ticketId}`, { signal: controller.signal })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || `Ticket not found (${res.status})`)
        }
        const data = await res.json()
        if (controller.signal.aborted) return
        if (!data.ticket) {
          setLoadError('Ticket not found')
          return
        }
        upsertTicket(data.ticket as KanbanTicket)
      } catch (loadFailure) {
        if (controller.signal.aborted) return
        setLoadError(loadFailure instanceof Error ? loadFailure.message : 'Failed to load ticket')
      }
    }

    loadTicket()
    return () => controller.abort()
  }, [project, ticketId, ticket, upsertTicket])

  useEffect(() => {
    let cancelled = false

    async function fetchHorizons() {
      try {
        const res = await fetch('/api/kanban/horizons')
        if (!res.ok) return
        const data = await res.json()
        if (cancelled) return
        const names = (data.horizons || []).map((horizon: { name: string }) => horizon.name)
        setHorizonNames(names.filter((name: unknown): name is string => typeof name === 'string'))
      } catch (horizonError) {
        if (!cancelled) console.error('Failed to fetch the horizons:', horizonError)
      }
    }

    fetchHorizons()
    return () => {
      cancelled = true
    }
  }, [])

  const currentHorizon = useMemo(() => ticketHorizon(markdownContent), [markdownContent])
  const unsavedChanges = markdownContent !== savedContent

  function aFieldOtherThanTheEditorHasTheTarget(event: KeyboardEvent): boolean {
    const target = event.target
    if (!(target instanceof HTMLElement)) return false
    const field = target.closest('input, textarea, select, [contenteditable]')
    if (!field) return false
    return field !== editorRef.current
  }

  const handleShortcutOfTheCardView = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey) return

    if (event.key === 'Enter') {
      if (!event.altKey) return
      if (!isEditing) return
      if (aFieldOtherThanTheEditorHasTheTarget(event)) return
      event.preventDefault()
      if (isSaving || !unsavedChanges) return
      void handleSave()
      return
    }

    if (event.key === 'Escape') {
      if (!isEditing) return
      if (isSaving) return
      if (aFieldOtherThanTheEditorHasTheTarget(event)) return
      event.preventDefault()
      if (!confirmDiscardOfUnsavedChanges(unsavedChanges)) return
      handleCancel()
      return
    }

    if (event.key.toLowerCase() !== 'e') return
    if (isEditing) return
    if (aFieldOtherThanTheEditorHasTheTarget(event)) return
    event.preventDefault()
    setIsEditing(true)
  })

  useEffect(() => {
    if (isEditing) editorRef.current?.focus()
  }, [isEditing])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      handleShortcutOfTheCardView(event)
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  if (!ticket) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <div className="flex items-center gap-4 mb-6">
          <Link
            href={`/projects/${project}`}
            className="glass-card-flat px-3 py-2 flex items-center gap-2 text-[14px] hover:opacity-80 transition-opacity"
          >
            <ChevronLeft size={16} />
            <span>Back to Board</span>
          </Link>
        </div>
        <div className="glass-card p-12 text-center">
          <p style={{ color: loadError ? 'var(--error)' : 'var(--text-muted)' }}>
            {loadError || 'Loading ticket...'}
          </p>
        </div>
      </div>
    )
  }

  async function handleSave() {
    setIsSaving(true)
    try {
      const res = await fetch(`/api/kanban/ticket/${project}/${ticketId}/content`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: markdownContent, expectedHash }),
      })

      if (res.status === 409) {
        const data = await res.json().catch(() => ({}))
        if (typeof data.currentHash === 'string') setExpectedHash(data.currentHash)
        showError(data.message || 'Ticket changed since you started editing')
        return
      }
      if (!res.ok) throw new Error('Failed to save')

      const data = await res.json().catch(() => ({}))
      setExpectedHash(data.hash ?? null)
      setSavedContent(markdownContent)
      upsertTicket({ ...ticket, modifiedAt: data.modifiedAt || new Date().toISOString() })
      setIsEditing(false)
    } catch (saveError) {
      showError(saveError instanceof Error ? saveError.message : 'Failed to save')
    } finally {
      setIsSaving(false)
    }
  }

  function handleCancel() {
    if (isSaving) return
    setMarkdownContent(savedContent)
    setIsEditing(false)
  }

  async function handleToggleTask(line: number) {
    const flipped = toggleTaskLine(markdownContent, line)
    if (flipped === null) return

    try {
      const res = await fetch(`/api/kanban/ticket/${project}/${ticketId}/content`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: flipped, expectedHash }),
      })

      if (res.status === 409) {
        const data = await res.json().catch(() => ({}))
        if (typeof data.currentHash === 'string') setExpectedHash(data.currentHash)
        showError(data.message || 'Ticket changed since it was read')
        return
      }
      if (!res.ok) {
        showError('Failed to save the task')
        return
      }

      const data = await res.json().catch(() => ({}))
      setMarkdownContent(flipped)
      setSavedContent(flipped)
      setExpectedHash(data.hash ?? null)
      upsertTicket({ ...ticket, modifiedAt: data.modifiedAt || new Date().toISOString() })
    } catch (toggleError) {
      showError(toggleError instanceof Error ? toggleError.message : 'Failed to save the task')
    }
  }

  async function handlePhaseChange(nextPhase: KanbanPhase) {
    if (!ticket || nextPhase === ticket.phase) return

    setIsMovingPhase(true)
    try {
      const res = await fetch(`/api/kanban/ticket/${project}/${ticketId}/phase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phase: nextPhase }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        showError(
          data.message || data.error || `Could not move ${ticket.id} to ${PHASE_CONFIG[nextPhase].label}`
        )
        return
      }

      await moveTicketPhase(key, nextPhase, `moved from ${ticket.phase} to ${nextPhase}`)
      await refreshContent()
    } catch (moveError) {
      showError(
        moveError instanceof Error
          ? moveError.message
          : `Could not move ${ticket.id} to ${PHASE_CONFIG[nextPhase].label}`
      )
    } finally {
      setIsMovingPhase(false)
    }
  }

  async function writeHorizon(name: string | null) {
    const content = setTicketHorizon(markdownContent, name)

    try {
      const res = await fetch(`/api/kanban/ticket/${project}/${ticketId}/content`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, expectedHash }),
      })

      if (res.status === 409) {
        const data = await res.json().catch(() => ({}))
        if (typeof data.currentHash === 'string') setExpectedHash(data.currentHash)
        showError(data.message || 'Ticket changed since it was read')
        return
      }
      if (!res.ok) {
        showError('Failed to save the horizon')
        return
      }

      const data = await res.json().catch(() => ({}))
      setMarkdownContent(content)
      setSavedContent(content)
      setExpectedHash(data.hash ?? null)
      upsertTicket({ ...ticket, modifiedAt: data.modifiedAt || new Date().toISOString() })
    } catch (horizonError) {
      showError(horizonError instanceof Error ? horizonError.message : 'Failed to save the horizon')
    }
  }

  async function handleSetHorizon(name: string | null) {
    setIsSavingHorizon(true)
    try {
      await writeHorizon(name)
    } finally {
      setIsSavingHorizon(false)
    }
  }

  async function handleCreateHorizon() {
    const name = newHorizonName.trim()
    if (!isValidHorizonName(name)) {
      showError('A horizon needs a name of letters, numbers, dashes or underscores')
      return
    }

    setIsSavingHorizon(true)
    try {
      const res = await fetch('/api/kanban/horizons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', name }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok && res.status !== 409) {
        showError(typeof data.error === 'string' ? data.error : 'The horizon could not be created')
        return
      }
      setHorizonNames((names) => (names.includes(name) ? names : [...names, name]))
      setNewHorizonName('')
      await writeHorizon(name)
    } catch (createError) {
      showError(createError instanceof Error ? createError.message : 'The horizon could not be created')
    } finally {
      setIsSavingHorizon(false)
    }
  }

  const horizonOptions =
    currentHorizon !== null && !horizonNames.includes(currentHorizon)
      ? [...horizonNames, currentHorizon]
      : horizonNames

  const taskCount = ticket.tasks?.length || 0
  const completedCount = ticket.tasks?.filter((t) => t.checked).length || 0
  const allTasksComplete = taskCount === 0 || completedCount === taskCount

  return (
    <div className="animate-fade-in max-w-5xl">
      <div className="flex items-center justify-between mb-6">
        <Link
          href={`/projects/${project}`}
          className="glass-card-flat px-3 py-2 flex items-center gap-2 text-[14px] hover:opacity-80 transition-opacity"
        >
          <ChevronLeft size={16} />
          <span>Back to Board</span>
        </Link>

        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={handleCancel}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={isSaving ? undefined : <Check size={14} />}
                onClick={handleSave}
                disabled={isSaving || !unsavedChanges}
              >
                {isSaving ? 'Saving...' : <>Save <ShortcutHint keys="Alt+Enter" /></>}
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsEditing(true)}
            >
              Edit <ShortcutHint keys="E" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <span
          className="px-3 py-1 rounded-full text-[12px] font-semibold"
          style={{ background: 'var(--accent-muted)', color: 'var(--accent-text)' }}
        >
          {ticket.id}
        </span>
        <select
          id="ticket-phase"
          aria-label="Phase of the ticket"
          value={ticket.phase}
          onChange={(e) => void handlePhaseChange(e.target.value as KanbanPhase)}
          disabled={isMovingPhase || isEditing}
          className="px-3 py-1 rounded-full text-[12px] font-semibold"
          style={{ background: 'var(--tag-bg)', color: 'var(--text-secondary)' }}
        >
          {PHASES.map((phase) => (
            <option key={phase} value={phase}>{PHASE_CONFIG[phase].label}</option>
          ))}
        </select>
        {ticket.symbol && <span className="text-[18px]">{ticket.symbol}</span>}
        {taskCount > 0 && (
          <span
            className="px-3 py-1 rounded-full text-[12px] font-medium"
            style={{ background: allTasksComplete ? 'var(--success)' : 'var(--warning)', color: 'white' }}
          >
            {completedCount}/{taskCount} tasks
          </span>
        )}
        <div className="flex items-center gap-2 ml-2">
          <label htmlFor="ticket-horizon" className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Horizon
          </label>
          <select
            id="ticket-horizon"
            value={currentHorizon ?? ''}
            onChange={(e) => void handleSetHorizon(e.target.value === '' ? null : e.target.value)}
            disabled={isSavingHorizon}
            className="px-3 py-1 rounded-full text-[12px] font-semibold"
            style={{
              background: 'var(--tag-bg)',
              color: 'var(--text-secondary)',
              fontFamily: 'inherit',
            }}
            aria-label="Horizon of the ticket"
          >
            <option value="" className="text-[12px]">no horizon</option>
            {horizonOptions.map((name) => (
              <option key={name} value={name} className="text-[12px]">{name}</option>
            ))}
          </select>
          <input
            id="ticket-horizon-new"
            type="text"
            value={newHorizonName}
            onChange={(e) => setNewHorizonName(e.target.value)}
            placeholder="new horizon"
            className="input-glass px-2 py-1 text-[13px] w-32"
            aria-label="Name of a new horizon"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCreateHorizon}
            loading={isSavingHorizon}
            disabled={isSavingHorizon || !isValidHorizonName(newHorizonName.trim())}
          >
            Set
          </Button>
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-4">
          <textarea
            ref={editorRef}
            value={markdownContent}
            onChange={(e) => setMarkdownContent(e.target.value)}
            className="input-glass w-full min-h-[500px] font-mono text-[13px] leading-relaxed p-4"
            placeholder="Enter markdown content..."
            aria-label="The markdown of the ticket"
          />
          <div className="glass-card p-4 text-[13px]" style={{ color: 'var(--text-muted)' }}>
            Tip: Use markdown syntax for formatting. Tasks use - [x] / - [ ] syntax.
          </div>
        </div>
      ) : (
        <div className="glass-card p-6">
          <div className="prose-bentoboard">
            <MarkdownView
              content={markdownContent}
              documentPath={documentPath}
              onToggleTask={(line) => void handleToggleTask(line)}
            />
          </div>
        </div>
      )}

      {ticket.phaseHistory && ticket.phaseHistory.length > 0 && (
        <div className="mt-6">
          <h3 className="text-[16px] font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>
            Phase History
          </h3>
          <div className="glass-card p-4">
            <table className="w-full text-[13px] data-table">
              <thead>
                <tr style={{ color: 'var(--text-muted)' }}>
                  <th className="text-left font-medium pb-2">Phase</th>
                  <th className="text-left font-medium pb-2">Date</th>
                  <th className="text-left font-medium pb-2">Notes</th>
                </tr>
              </thead>
              <tbody>
                {ticket.phaseHistory.map((entry, index) => (
                  <tr key={index} style={{ color: 'var(--text-secondary)' }}>
                    <td className="py-2">{entry.phase}</td>
                    <td className="py-2 font-mono">{entry.date}</td>
                    <td className="py-2">{entry.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <ErrorPopup error={error} onDismiss={dismissError} />
    </div>
  )
}
