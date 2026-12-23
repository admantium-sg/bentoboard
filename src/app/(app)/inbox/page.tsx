'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { FileText, Check, Plus } from 'lucide-react'

import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { SortToggle } from '@/components/files/SortToggle'
import { ImagePicker } from '@/components/files/ImagePicker'
import { formatTimestamp } from '@/lib/format-date'
import { pathHref } from '@/lib/path-href'
import { INBOX_ROOT } from '@/lib/board'
import { sortFilesByTimestamp } from '@/lib/file-tree'
import { refusedImages, uploadImage } from '@/lib/image-upload'
import { imageAnchor, withBlankLine } from '@/lib/image-assets'
import { readInboxSort, writeInboxSort, type InboxSort } from '@/lib/inbox-sort'
import { useFolderTree } from '@/lib/use-folder-tree'
import { useExplorerPath } from '@/lib/use-explorer-path'

const ROOT = INBOX_ROOT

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
  const { files, error, isLoading, reload } = useFolderTree(ROOT)
  useExplorerPath('/inbox')
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [newFileTitle, setNewFileTitle] = useState('')
  const [newFileContent, setNewFileContent] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [newFileFiles, setNewFileFiles] = useState<File[]>([])
  const [createMessage, setCreateMessage] = useState<string | null>(null)
  // The order lives in a cookie: the list is loaded again every 30 s and the
  // order of the user has to survive it. The rows are built on the client, so
  // the order of the cookie causes no mismatch of the markup.
  const [sort, setSort] = useState<InboxSort>(readInboxSort)

  const ordered = useMemo(
    () => (sort === 'date' ? sortFilesByTimestamp(files) : files),
    [files, sort]
  )

  function toggleSort(): void {
    const next: InboxSort = sort === 'name' ? 'date' : 'name'
    setSort(next)
    writeInboxSort(next)
  }

  async function handleCreateFile() {
    if (!newFileTitle.trim()) return
    setIsCreating(true)
    setCreateError(null)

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

      // The attachments of the new note go into the assets folder of the note.
      const refused = refusedImages(newFileFiles)
      let failure: string | null = null
      if (refused.length > 0) {
        failure = `Only PNG and JPEG images are supported: ${refused.join(', ')}`
      }
      let stored = 0
      // The link of every picture goes into the note: the note is written with
      // the anchor in the same write as the picture.
      let noteContent = fullContent
      for (const file of newFileFiles) {
        try {
          const alt = file.name.replace(/\.[^.]+$/, '')
          const uploaded = await uploadImage(docPath, file, { before: withBlankLine(noteContent), after: '', alt })
          noteContent = uploaded.content ?? withBlankLine(noteContent) + imageAnchor(alt, uploaded.link)
          stored += 1
        } catch (cause) {
          failure = cause instanceof Error ? cause.message : 'Failed to upload the image'
        }
      }
      if (stored > 0) {
        setCreateMessage(`${stored} image${stored === 1 ? '' : 's'} attached`)
      }
      if (failure !== null) {
        // The dialog stays open: the user sees why the images are missing.
        setCreateError(failure)
        return
      }

      setIsDialogOpen(false)
      setNewFileTitle('')
      setNewFileContent('')
      setNewFileFiles([])
      reload()
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : 'Failed to create file')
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

      {createMessage !== null && (
        <p role="status" className="mb-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {createMessage}
        </p>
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
            <SortToggle active={sort === 'date'} onToggle={toggleSort} className="ml-auto" />
          </div>
          <div className="border-t" style={{ borderColor: 'var(--divider)' }}>
            {ordered.map((file) => (
              <div
                key={file.path}
                className="flex items-center gap-2 py-2 px-3 hover:bg-[var(--nav-item-hover)] rounded-lg transition-colors"
              >
                {file.done === true ? (
                  <span title="Done" aria-label="Done" className="flex-shrink-0 flex items-center">
                    <Check size={15} strokeWidth={2} style={{ color: 'var(--success)' }} />
                  </span>
                ) : (
                  <FileText size={15} strokeWidth={1.6} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                )}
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
                <span
                  className="text-[11px] font-mono flex-shrink-0 text-right w-[132px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {formatTimestamp(file.modifiedAt)}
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
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Attachments (optional)
            </label>
            <ImagePicker files={newFileFiles} onChange={setNewFileFiles} />
          </div>
          {createError !== null && (
            <div role="alert" className="p-3 rounded-lg text-[13px]" style={{ background: 'var(--danger)', color: 'white' }}>
              {createError}
            </div>
          )}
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
