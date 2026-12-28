'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, Check, FileText, Folder, FolderOpen, Trash2 } from 'lucide-react'

import { DeleteDialog } from '@/components/files/DeleteDialog'
import { SortToggle } from '@/components/files/SortToggle'
import { formatTimestamp } from '@/lib/format-date'
import { countTree, filterTree, sortTreeByTimestamp, type TreeNode } from '@/lib/file-tree'
import { isDocumentPath } from '@/lib/document-scope'
import { pathHref } from '@/lib/path-href'
import { deletePaths, cn } from '@/lib/utils'

interface FolderTreeProps {
  nodes: TreeNode[]
  filter?: string
  root?: string
  onChange?: () => void
}

interface DeleteTarget {
  node: TreeNode
  type: 'file' | 'directory'
}

interface DeleteSelection {
  paths: string[]
}

function formatSize(size: number | undefined): string {
  if (size === undefined) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} kB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function isDocument(path: string): boolean {
  const name = path.split('/').pop() ?? ''
  return name.endsWith('.md') || name.endsWith('.txt')
}

export function countFiles(node: TreeNode): number {
  if (node.type === 'file') return 1
  return (node.children ?? []).reduce((sum, child) => sum + countFiles(child), 0)
}

export function FolderTree({ nodes, filter = '', root = '', onChange }: FolderTreeProps) {
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [targetToDelete, setTargetToDelete] = useState<DeleteTarget | null>(null)
  const [selectionToDelete, setSelectionToDelete] = useState<DeleteSelection | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [sortByTimestamp, setSortByTimestamp] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const hasSelection = selected.length > 0

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelected([])
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const visible = useMemo(() => filterTree(nodes, filter), [nodes, filter])
  const ordered = useMemo(() => sortByTimestamp ? sortTreeByTimestamp(visible) : visible, [visible, sortByTimestamp])
  const counts = useMemo(() => countTree(visible), [visible])

  const toggle = (path: string, isOpen: boolean) => {
    setOverrides((previous) => ({ ...previous, [path]: !isOpen }))
  }

  const repoPath = (path: string) => (root === '' ? path : `${root}/${path}`)

  function openDeleteDialog(node: TreeNode, type: 'file' | 'directory') {
    setDeleteError(null)
    if (hasSelection) {
      setTargetToDelete(null)
      setSelectionToDelete({ paths: selected })
    } else {
      setSelectionToDelete(null)
      setTargetToDelete({ node, type })
    }
    setIsDeleteDialogOpen(true)
  }

  function toggleSelection(path: string) {
    setSelected((previous) => previous.includes(path)
      ? previous.filter((item) => item !== path)
      : [...previous, path])
  }

  function isSelected(path: string) {
    return selected.includes(repoPath(path))
  }

  async function handleDelete() {
    const paths = selectionToDelete !== null
      ? selectionToDelete.paths
      : targetToDelete !== null
        ? [repoPath(targetToDelete.node.path)]
        : []
    if (paths.length === 0) return
    setIsDeleting(true)
    setDeleteError(null)
    try {
      await deletePaths(paths)
      setIsDeleteDialogOpen(false)
      setTargetToDelete(null)
      setSelectionToDelete(null)
      setSelected([])
      onChange?.()
    } catch (error) {
      const fallback = targetToDelete?.type === 'directory' ? 'Failed to delete the folder' : 'Failed to delete the file'
      setDeleteError(error instanceof Error ? error.message : fallback)
    } finally {
      setIsDeleting(false)
    }
  }

  function renderRows(list: TreeNode[], depth: number) {
    return list.map((node) => {
      if (node.type === 'file') {
        const label = (
          <span className="text-[13px] truncate" style={{ color: 'var(--text-primary)' }}>
            {node.name}
          </span>
        )

        return (
          <div
            key={node.path}
            onClick={() => toggleSelection(repoPath(node.path))}
            className="flex items-center gap-2 py-1.5 pr-3 hover:bg-[var(--nav-item-hover)] rounded-lg transition-colors group cursor-default"
            style={{
              paddingLeft: `${depth * 16 + 8}px`,
              background: isSelected(node.path)
                ? 'var(--nav-item-active)'
                : node.done === true
                  ? 'var(--done-bg)'
                  : undefined,
            }}
          >
            <FileText size={15} strokeWidth={1.6} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
            {node.done === true && (
              <span title="Done" aria-label="Done" className="flex-shrink-0 flex items-center">
                <Check size={14} strokeWidth={2} style={{ color: 'var(--success)' }} />
              </span>
            )}
            {isDocument(node.path) && isDocumentPath(repoPath(node.path)) ? (
              <Link
                href={pathHref('/docs', repoPath(node.path))}
                className="truncate hover:underline"
                onClick={(event) => event.stopPropagation()}
              >
                {label}
              </Link>
            ) : (
              label
            )}
            <span className="text-[11px] font-mono ml-auto flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
              {formatTimestamp(node.modifiedAt)}
            </span>
            <span className="text-[11px] font-mono flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
              {formatSize(node.size)}
            </span>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                openDeleteDialog(node, 'file')
              }}
              className={cn(
                'p-1 rounded-lg hover:bg-red-500/20 transition-colors flex-shrink-0',
                hasSelection ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
              )}
              title={`Delete ${node.name}`}
              aria-label={`Delete ${node.name}`}
            >
              <Trash2 size={14} style={{ color: 'var(--text-muted)' }} />
            </button>
          </div>
        )
      }

      const isOpen = overrides[node.path] ?? depth === 0
      const children = node.children ?? []

      return (
        <div key={node.path}>
          <div
            onClick={() => toggleSelection(repoPath(node.path))}
            className="flex items-center gap-2 py-1.5 pr-3 hover:bg-[var(--nav-item-hover)] rounded-lg transition-colors group cursor-default"
            style={{
              paddingLeft: `${depth * 16 + 8}px`,
              background: isSelected(node.path) ? 'var(--nav-item-active)' : undefined,
            }}
          >
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                toggle(node.path, isOpen)
              }}
              className="flex items-center gap-2 min-w-0 flex-1 text-left"
              title={`${isOpen ? 'Close' : 'Open'} ${node.name}`}
            >
              {isOpen
                ? <ChevronDown size={15} strokeWidth={1.8} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                : <ChevronRight size={15} strokeWidth={1.8} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />}
              {isOpen
                ? <FolderOpen size={15} strokeWidth={1.6} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                : <Folder size={15} strokeWidth={1.6} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />}
              <span className="text-[13px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {node.name}
              </span>
            </button>
            <span className="text-[11px] font-mono flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
              {children.length}
            </span>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                openDeleteDialog(node, 'directory')
              }}
              className={cn(
                'p-1 rounded-lg hover:bg-red-500/20 transition-colors flex-shrink-0',
                hasSelection ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
              )}
              title={`Delete ${node.name}`}
              aria-label={`Delete ${node.name}`}
            >
              <Trash2 size={14} style={{ color: 'var(--text-muted)' }} />
            </button>
          </div>
          {isOpen && renderRows(children, depth + 1)}
        </div>
      )
    })
  }

  return (
    <div className="glass-card p-2">
      <div
        className="group flex items-center gap-3 px-3 py-2 text-[11px] font-mono"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>{counts.folders} folders</span>
        <span>{counts.files} files</span>
        {filter.trim() !== '' && <span>{`filtered by "${filter.trim()}"`}</span>}
        {hasSelection && (
          <span style={{ color: 'var(--nav-item-active-text)' }}>
            {`${selected.length} selected`}
          </span>
        )}
        <SortToggle
          active={sortByTimestamp}
          onToggle={() => setSortByTimestamp((previous) => !previous)}
          visible={false}
          className="ml-auto"
        />
      </div>
      {deleteError !== null && (
        <p role="alert" className="px-3 py-2 text-[12px]" style={{ color: 'var(--text-danger, #f87171)' }}>
          {deleteError}
        </p>
      )}
      <div className="border-t" style={{ borderColor: 'var(--divider)' }}>
        {renderRows(ordered, 0)}
      </div>
      <DeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        name={targetToDelete?.node.name ?? ''}
        type={targetToDelete?.type ?? 'directory'}
        fileCount={targetToDelete?.type === 'directory' ? countFiles(targetToDelete.node) : 0}
        isDeleting={isDeleting}
        bulk={selectionToDelete !== null}
      />
    </div>
  )
}
