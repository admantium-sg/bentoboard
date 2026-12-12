'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { FolderTree } from '@/components/files/FolderTree'
import { useFolderTree } from '@/lib/use-folder-tree'
import { useExplorerPath } from '@/lib/use-explorer-path'
import { SKILLS_ROOT } from '@/lib/board'
import { Plus } from 'lucide-react'

const ROOT = SKILLS_ROOT

export default function SkillsPage() {
  const { nodes, error, isLoading, reload } = useFolderTree(ROOT)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newContent, setNewContent] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  useExplorerPath('/skills')

  async function handleCreate() {
    const name = newTitle.trim().replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, '-').toLowerCase()
    if (name === '') return

    setIsCreating(true)
    setCreateError(null)
    try {
      const docPath = `${ROOT}/${name}.md`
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

      setIsDialogOpen(false)
      setNewTitle('')
      setNewContent('')
      reload()
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : 'Failed to create skill')
    } finally {
      setIsCreating(false)
    }
  }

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
      ) : nodes.length === 0 ? (
        <EmptyState
          title="No skills yet"
          description="Add a document to the skills folder of your repository."
        />
      ) : (
        <FolderTree nodes={nodes} root={ROOT} onChange={reload} />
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
          {createError !== null && (
            <div role="alert" className="p-3 rounded-lg text-[13px]" style={{ background: 'var(--danger)', color: 'white' }}>
              {createError}
            </div>
          )}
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
