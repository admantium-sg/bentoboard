'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FileText, Plus } from 'lucide-react'

import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { pathHref } from '@/lib/path-href'
import { useBentoStore } from '@/lib/store'
import { formatRelativeTime } from '@/lib/utils'

interface SkillDoc {
  path: string
  title: string
  category: string
  project: string
  modifiedAt: string
}

export default function SkillsPage() {
  const { docs, setDocs } = useBentoStore()
  const [isLoading, setIsLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newContent, setNewContent] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadSkills() {
      setIsLoading(true)
      try {
        const res = await fetch('/api/docs/list?category=skills', { signal: controller.signal })
        if (!res.ok) throw new Error('Failed to fetch skills')
        const data: unknown = await res.json()
        if (!controller.signal.aborted) {
          setDocs((data as { docs?: SkillDoc[] }).docs ?? [])
        }
      } catch {
        if (!controller.signal.aborted) setError('Failed to load skills')
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    void loadSkills()
    return () => controller.abort()
  }, [setDocs])

  async function handleCreate() {
    const name = newTitle.trim().replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, '-').toLowerCase()
    if (name === '') return

    setIsCreating(true)
    setError(null)
    try {
      const docPath = `skills/${name}.md`
      const content = newContent.trim() === '' ? `# ${newTitle.trim()}\n\n` : newContent
      const res = await fetch(`/api/docs/${docPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      })
      if (!res.ok) {
        const data: unknown = await res.json().catch(() => ({}))
        throw new Error((data as { error?: string }).error ?? 'Failed to create skill')
      }

      const listRes = await fetch('/api/docs/list?category=skills')
      if (listRes.ok) {
        const data: unknown = await listRes.json()
        setDocs((data as { docs?: SkillDoc[] }).docs ?? [])
      }
      setIsDialogOpen(false)
      setNewTitle('')
      setNewContent('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create skill')
    } finally {
      setIsCreating(false)
    }
  }

  const skillDocs = docs.filter((doc) => doc.category === 'skills')

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader
        title="Skills"
        description="Reusable knowledge from the connected repository"
        actions={(
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setIsDialogOpen(true)}>
            New Skill
          </Button>
        )}
      />

      {error !== null && (
        <div role="alert" className="mb-4 p-3 rounded-lg text-[13px]" style={{ background: 'var(--danger)', color: 'white' }}>
          {error}
        </div>
      )}

      {isLoading ? (
        <div role="status" className="glass-card p-12 text-center" style={{ color: 'var(--text-muted)' }}>
          Loading skills...
        </div>
      ) : skillDocs.length === 0 ? (
        <EmptyState
          title="No skills yet"
          description="Add a document to the skills folder of your repository."
        />
      ) : (
        <div className="space-y-3">
          {skillDocs.map((doc) => (
            <Link
              key={doc.path}
              href={pathHref('/docs', doc.path)}
              className="glass-card p-4 flex items-center gap-3 hover:opacity-80 transition-opacity"
            >
              <FileText size={18} style={{ color: 'var(--text-muted)' }} />
              <div className="flex-1 min-w-0">
                <h3 className="text-[15px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                  {doc.title}
                </h3>
                <p className="text-[12px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                  {doc.path}
                </p>
              </div>
              <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                {formatRelativeTime(doc.modifiedAt)}
              </span>
            </Link>
          ))}
        </div>
      )}

      <Dialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        title="New Skill"
        description="Create a markdown file in the skills folder"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Title
            </label>
            <input
              type="text"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="Safe commits"
              className="input-glass w-full px-3 py-2 text-[14px]"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Content (optional)
            </label>
            <textarea
              value={newContent}
              onChange={(event) => setNewContent(event.target.value)}
              placeholder="Start writing..."
              className="input-glass w-full min-h-[150px] px-3 py-2 text-[13px] font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" disabled={isCreating} onClick={() => void handleCreate()}>
              {isCreating ? 'Creating...' : 'Create'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
