'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { FileText, Plus } from 'lucide-react'

import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { flattenFiles, type FlatFile, type TreeNode } from '@/lib/file-tree'
import { pathHref } from '@/lib/path-href'

const ROOT = 'inbox'

function formatSize(size: number | undefined): string {
  if (size === undefined) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} kB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function isDocument(name: string): boolean {
  return name.endsWith('.md') || name.endsWith('.txt')
}

export default function InboxPage() {
  const [files, setFiles] = useState<FlatFile[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [newFileTitle, setNewFileTitle] = useState('')
  const [newFileContent, setNewFileContent] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadInbox = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/fs/tree?path=${ROOT}`, { signal })
      if (!res.ok) throw new Error('Failed to load inbox')
      const data: unknown = await res.json()
      const nodes = (data as { tree?: unknown }).tree
      if (!Array.isArray(nodes)) throw new Error('Unexpected tree payload')
      if (!signal?.aborted) setFiles(flattenFiles(nodes as TreeNode[]))
    } catch (cause) {
      if (!signal?.aborted) {
        setError(cause instanceof Error ? cause.message : 'Failed to load inbox')
      }
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadInbox(controller.signal)
    return () => controller.abort()
  }, [loadInbox])

  async function handleCreateFile() {
    if (!newFileTitle.trim()) return
    setIsCreating(true)
    setError(null)

    try {
      const filename = newFileTitle.trim().replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, '-').toLowerCase()
      const docPath = `${ROOT}/${filename}.md`
      const content = newFileContent || `# ${newFileTitle}\n\n`
      const fullContent = content.startsWith('# ') ? content : `# ${newFileTitle}\n\n${content}`

      const res = await fetch(`/api/docs/${docPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: fullContent }),
      })

      if (!res.ok) {
        const data: unknown = await res.json().catch(() => ({}))
        throw new Error((data as { error?: string }).error ?? 'Failed to create file')
      }

      setIsDialogOpen(false)
      setNewFileTitle('')
      setNewFileContent('')
      await loadInbox()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to create file')
    } finally {
      setIsCreating(false)
    }
  }

  if (isLoading) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <PageHeader title="Inbox" description="Quick capture and inbox zero" />
        <div className="glass-card p-12 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)] mx-auto"></div>
          <p className="mt-4" style={{ color: 'var(--text-muted)' }}>Loading inbox...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader
        title="Inbox"
        description="Quick capture and inbox zero"
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={14} />}
            onClick={() => setIsDialogOpen(true)}
          >
            New File
          </Button>
        }
      />

      {error !== null && (
        <div role="alert" className="mb-4 p-3 rounded-lg text-[13px]" style={{ background: 'var(--danger)', color: 'white' }}>
          {error}
        </div>
      )}

      {files.length === 0 ? (
        <EmptyState
          title="Inbox is empty"
          description="Capture ideas, tasks, and notes here. Click 'New File' to add your first item."
        />
      ) : (
        <div className="glass-card p-2">
          <div className="flex items-center gap-3 px-3 py-2 text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
            <span>{files.length} files</span>
          </div>
          <div className="border-t" style={{ borderColor: 'var(--divider)' }}>
            {files.map((file) => (
              <div
                key={file.path}
                className="flex items-center gap-2 py-2 px-3 hover:bg-[var(--nav-item-hover)] rounded-lg transition-colors"
              >
                <FileText size={15} strokeWidth={1.6} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                {isDocument(file.name) ? (
                  <Link
                    href={pathHref('/docs', `${ROOT}/${file.path}`)}
                    className="text-[13px] truncate hover:underline"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {file.name}
                  </Link>
                ) : (
                  <span className="text-[13px] truncate" style={{ color: 'var(--text-primary)' }}>
                    {file.name}
                  </span>
                )}
                <span className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                  {file.path}
                </span>
                <span className="text-[11px] font-mono ml-auto flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {formatSize(file.size)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <Dialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        title="New Inbox Item"
        description="Create a new markdown file in your inbox"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Title
            </label>
            <input
              type="text"
              value={newFileTitle}
              onChange={(e) => setNewFileTitle(e.target.value)}
              placeholder="My new item"
              className="input-glass w-full px-3 py-2 text-[14px]"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Content (optional)
            </label>
            <textarea
              value={newFileContent}
              onChange={(e) => setNewFileContent(e.target.value)}
              placeholder="Start writing..."
              className="input-glass w-full min-h-[150px] px-3 py-2 text-[13px] font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateFile}
              loading={isCreating}
              disabled={!newFileTitle.trim() || isCreating}
            >
              Create
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
