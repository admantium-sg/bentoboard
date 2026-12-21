'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useBentoStore } from '@/lib/store'
import { Button } from '@/components/ui/Button'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import type { KanbanTicket } from '@/lib/types'
import { ChevronLeft, Check, RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { MarkdownView } from '@/components/markdown/MarkdownView'
import { toggleTaskLine } from '@/lib/task-list'

export default function TicketDetailPage() {
  const params = useParams()
  const project = params.project as string
  const ticketId = (params.id as string).toUpperCase()
  const key = `${project}/${ticketId}`
  const ticket = useBentoStore((s) => s.tickets[key])
  const upsertTicket = useBentoStore((s) => s.upsertTicket)
  const { error, showError, dismissError } = useErrorPopup()
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [markdownContent, setMarkdownContent] = useState('')
  const [documentPath, setDocumentPath] = useState<string | null>(null)
  const [savedContent, setSavedContent] = useState('')
  const [expectedHash, setExpectedHash] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!ticket) return
    const controller = new AbortController()

    async function loadContent() {
      try {
        const res = await fetch(`/api/kanban/ticket/${project}/${ticketId}/content`, { signal: controller.signal })
        if (!res.ok) return
        const data = await res.json()
        if (controller.signal.aborted) return
        const content = data.content || ''
        setMarkdownContent(content)
        setSavedContent(content)
        setExpectedHash(data.hash ?? null)
        setDocumentPath(typeof data.path === 'string' ? data.path : null)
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
    setMarkdownContent(savedContent)
    setIsEditing(false)
  }

  /**
   * Flip the marker of a task in the file of the ticket.
   *
   * The line comes from the markdown view: it is the line of the file. The
   * file is written with the hash of the read, so a file that changed in the
   * meantime is not overwritten.
   */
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
                disabled={isSaving}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsEditing(true)}
            >
              Edit
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <span
          className="px-3 py-1 rounded-full text-[12px] font-semibold"
          style={{ background: 'var(--accent-muted)', color: 'var(--accent-text)' }}
        >
          {ticket.id}
        </span>
        <span
          className="px-3 py-1 rounded-full text-[12px] font-semibold"
          style={{ background: 'var(--tag-bg)', color: 'var(--text-secondary)' }}
        >
          {ticket.phase}
        </span>
        {ticket.symbol && <span className="text-[18px]">{ticket.symbol}</span>}
        {taskCount > 0 && (
          <span
            className="px-3 py-1 rounded-full text-[12px] font-medium"
            style={{ background: allTasksComplete ? 'var(--success)' : 'var(--warning)', color: 'white' }}
          >
            {completedCount}/{taskCount} tasks
          </span>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-4">
          <textarea
            value={markdownContent}
            onChange={(e) => setMarkdownContent(e.target.value)}
            className="input-glass w-full min-h-[500px] font-mono text-[13px] leading-relaxed p-4"
            placeholder="Enter markdown content..."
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
