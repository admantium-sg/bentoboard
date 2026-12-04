'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'

import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { FolderTree } from '@/components/files/FolderTree'
import { useFolderTree } from '@/lib/use-folder-tree'
import { useExplorerPath } from '@/lib/use-explorer-path'

export default function FileListPage() {
  const { nodes, error, isLoading, reload } = useFolderTree('')
  const [filter, setFilter] = useState('')
  useExplorerPath('/file-list')

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader
        title="File List"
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
        <div role="alert" className="glass-card p-6 text-[13px]" style={{ color: 'var(--text-danger, #f87171)' }}>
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

      {!isLoading && error === null && nodes.length === 0 && (
        <EmptyState
          title="The repository is empty"
          description="Connect a repository with content, or commit something first."
        />
      )}

      {!isLoading && error === null && nodes.length > 0 && (
        <FolderTree nodes={nodes} filter={filter} onChange={reload} />
      )}
    </div>
  )
}
