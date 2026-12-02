'use client'

import { useCallback, useEffect, useState } from 'react'

import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { FolderTree } from '@/components/files/FolderTree'
import type { TreeNode } from '@/lib/file-tree'
import { Search, FolderPlus, FilePlus } from 'lucide-react'

const ROOT = 'research'

export default function ResearchPage() {
  const [tree, setTree] = useState<TreeNode[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [isFolderDialogOpen, setIsFolderDialogOpen] = useState(false)
  const [isFileDialogOpen, setIsFileDialogOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [newFileName, setNewFileName] = useState('')
  const [newFileContent, setNewFileContent] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadResearch = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/fs/tree?path=${ROOT}`, { signal })
      if (!res.ok) throw new Error('Failed to load research')
      const data: unknown = await res.json()
      const nodes = (data as { tree?: unknown }).tree
      if (!Array.isArray(nodes)) throw new Error('Unexpected tree payload')
      if (!signal?.aborted) setTree(nodes as TreeNode[])
    } catch (cause) {
      if (!signal?.aborted) {
        setError(cause instanceof Error ? cause.message : 'Failed to load research')
      }
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadResearch(controller.signal)
    return () => controller.abort()
  }, [loadResearch])

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return
    setIsCreating(true)
    setError(null)

    try {
      const folderPath = `${ROOT}/${newFolderName.trim().replace(/[^a-zA-Z0-9-_]/g, '')}`
      const res = await fetch('/api/fs/mkdir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: folderPath }),
      })

      if (!res.ok) {
        const data: unknown = await res.json().catch(() => ({}))
        throw new Error((data as { error?: string }).error ?? 'Failed to create folder')
      }

      setIsFolderDialogOpen(false)
      setNewFolderName('')
      await loadResearch()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to create folder')
    } finally {
      setIsCreating(false)
    }
  }

  async function handleCreateFile() {
    if (!newFileName.trim()) return
    setIsCreating(true)
    setError(null)

    try {
      const fileName = newFileName.trim().replace(/[^a-zA-Z0-9-_]/g, '')
      const filePath = `${ROOT}/${fileName}.md`
      const content = newFileContent || `# ${fileName}\n\n`
      const fullContent = content.startsWith('# ') ? content : `# ${fileName}\n\n${content}`

      const res = await fetch('/api/fs/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath, content: fullContent }),
      })

      if (!res.ok) {
        const data: unknown = await res.json().catch(() => ({}))
        throw new Error((data as { error?: string }).error ?? 'Failed to create file')
      }

      setIsFileDialogOpen(false)
      setNewFileName('')
      setNewFileContent('')
      await loadResearch()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to create file')
    } finally {
      setIsCreating(false)
    }
  }

  if (isLoading) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <PageHeader title="Research" description="Research findings and documentation" />
        <div className="glass-card p-12 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)] mx-auto"></div>
          <p className="mt-4" style={{ color: 'var(--text-muted)' }}>Loading research...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader
        title="Research"
        description="Research findings and documentation"
        actions={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search research..."
                className="input-glass pl-10 pr-4 py-2 text-[14px] w-64"
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={<FolderPlus size={14} />}
              onClick={() => setIsFolderDialogOpen(true)}
            >
              New Folder
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<FilePlus size={14} />}
              onClick={() => setIsFileDialogOpen(true)}
            >
              New File
            </Button>
          </div>
        }
      />

      {error !== null && (
        <div role="alert" className="mb-4 p-3 rounded-lg text-[13px]" style={{ background: 'var(--danger)', color: 'white' }}>
          {error}
        </div>
      )}

      {tree.length === 0 ? (
        <EmptyState
          title="No research yet"
          description="Research files from the research/ directory will appear here."
        />
      ) : (
        <FolderTree nodes={tree} root={ROOT} filter={searchQuery} />
      )}

      {/* New Folder Dialog */}
      <Dialog
        isOpen={isFolderDialogOpen}
        onClose={() => setIsFolderDialogOpen(false)}
        title="New Research Folder"
        description="Create a new folder in the research directory"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Folder Name
            </label>
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="my-research"
              className="input-glass w-full px-3 py-2 text-[14px]"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsFolderDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateFolder}
              loading={isCreating}
              disabled={!newFolderName.trim() || isCreating}
            >
              Create
            </Button>
          </div>
        </div>
      </Dialog>

      {/* New File Dialog */}
      <Dialog
        isOpen={isFileDialogOpen}
        onClose={() => setIsFileDialogOpen(false)}
        title="New Research File"
        description="Create a new markdown file in the research directory"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              File Name (without .md extension)
            </label>
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="my-findings"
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
            <Button variant="ghost" size="sm" onClick={() => setIsFileDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateFile}
              loading={isCreating}
              disabled={!newFileName.trim() || isCreating}
            >
              Create
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
