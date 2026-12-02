'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'

import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { FolderTree } from '@/components/files/FolderTree'
import type { TreeNode } from '@/lib/file-tree'

export default function FilesPage() {
  const [tree, setTree] = useState<TreeNode[]>([])
  const [filter, setFilter] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadTree() {
      setIsLoading(true)
      try {
        const response = await fetch('/api/fs/tree?path=', { signal: controller.signal })
        if (!response.ok) throw new Error('Failed to load the repository tree')
        const payload: unknown = await response.json()
        if (typeof payload !== 'object' || payload === null) throw new Error('Unexpected tree payload')
        const nodes = (payload as { tree?: unknown }).tree
        if (!Array.isArray(nodes)) throw new Error('Unexpected tree payload')

        setTree(nodes as TreeNode[])
        setError(null)
      } catch (cause) {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : 'Failed to load the repository tree')
      } finally {
        setIsLoading(false)
      }
    }

    void loadTree()
    return () => controller.abort()
  }, [])

  const hasContent = useMemo(() => tree.length > 0, [tree])

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader
        title="File Explorer"
        description="Every folder of the connected repository, starting at its root."
        actions={
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl"
            style={{ background: 'var(--nav-item-hover)', border: '1px solid var(--divider)' }}
          >
            <Search size={15} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter by name"
              className="bg-transparent outline-none text-[13px] w-44"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
        }
      />

      {error !== null && (
        <div className="glass-card p-6 text-[13px]" style={{ color: 'var(--text-danger, #f87171)' }}>
          {error}
        </div>
      )}

      {isLoading && (
        <div className="glass-card p-12 text-center">
          <div
            className="inline-block animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)]"
          />
          <p className="mt-4 text-[13px]" style={{ color: 'var(--text-muted)' }}>Loading the repository tree...</p>
        </div>
      )}

      {!isLoading && error === null && !hasContent && (
        <EmptyState
          title="The repository is empty"
          description="Connect a repository with content, or commit something first."
        />
      )}

      {!isLoading && error === null && hasContent && (
        <FolderTree nodes={tree} filter={filter} />
      )}
    </div>
  )
}
