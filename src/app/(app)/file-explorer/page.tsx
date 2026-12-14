'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { FileText, FolderOpen } from 'lucide-react'
import { isDocumentPath } from '@/lib/document-scope'
import { folderHref, folderLabel } from '@/lib/workspace-links'
import { useExplorerPath } from '@/lib/use-explorer-path'

interface RootEntry {
  name: string
  path: string
  type: 'directory' | 'file'
}

function isRootEntry(value: unknown): value is RootEntry {
  if (typeof value !== 'object' || value === null) return false
  if (!('name' in value) || typeof value.name !== 'string') return false
  if (!('path' in value) || typeof value.path !== 'string') return false
  if (!('type' in value)) return false
  return value.type === 'directory' || value.type === 'file'
}

export default function FileExplorerIndexPage() {
  const [entries, setEntries] = useState<RootEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  useExplorerPath('/file-explorer')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function fetchRoot() {
      try {
        const response = await fetch('/api/fs/file-explorer?path=', { signal: controller.signal })
        if (!response.ok) throw new Error('Failed to load workspace')
        const payload: unknown = await response.json()
        if (typeof payload !== 'object' || payload === null || !('entries' in payload) || !Array.isArray(payload.entries)) {
          throw new Error('Invalid workspace listing')
        }
        if (!controller.signal.aborted) setEntries(payload.entries.filter(isRootEntry))
      } catch (fetchError) {
        if (!controller.signal.aborted) {
          setError(fetchError instanceof Error ? fetchError.message : 'Failed to load workspace')
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    void fetchRoot()
    return () => controller.abort()
  }, [])

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader title="File Explorer" description={`${entries.length} items`} />

      {error !== null && (
        <div role="alert" className="glass-card p-6 text-[14px]" style={{ color: 'var(--danger)' }}>
          {error}
        </div>
      )}

      {isLoading && error === null && (
        <div role="status" className="glass-card p-12 text-center" style={{ color: 'var(--text-muted)' }}>
          Loading workspace...
        </div>
      )}

      {!isLoading && error === null && entries.length === 0 && (
        <EmptyState title="Workspace is empty" description="No files or folders were found at the workspace root." />
      )}

      {!isLoading && error === null && entries.length > 0 && (
        <div className="space-y-2">
          {entries.map((entry) => {
            const isFolder = entry.type === 'directory'
            // A document of the workspace opens in the editor. A file of the user
            // is no document of BentoBoard, so it stays plain text.
            const isDocument = !isFolder && isDocumentPath(entry.path)
            const href = isFolder
              ? folderHref(entry.path)
              : isDocument
                ? `/docs/${entry.path}`
                : null

            const content = (
              <>
                {isFolder
                  ? <FolderOpen size={18} style={{ color: 'var(--accent)' }} />
                  : <FileText size={18} style={{ color: 'var(--text-muted)' }} />}
                <span className="text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>
                  {isFolder ? folderLabel(entry.name) : entry.name}
                </span>
              </>
            )

            if (href === null) {
              return (
                <div
                  key={entry.path}
                  className="glass-card p-4 flex items-center gap-3"
                >
                  {content}
                </div>
              )
            }

            return (
              <Link
                key={entry.path}
                href={href}
                className="glass-card p-4 flex items-center gap-3 hover:opacity-80 transition-opacity"
              >
                {content}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
