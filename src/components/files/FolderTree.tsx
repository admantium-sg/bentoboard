'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDownWideNarrow, ChevronDown, ChevronRight, Check, FileText, Folder, FolderOpen, Trash2 } from 'lucide-react'

import { DeleteDialog } from '@/components/files/DeleteDialog'
import { formatTimestamp } from '@/lib/format-date'
import { countTree, filterTree, sortTreeByTimestamp, type TreeNode } from '@/lib/file-tree'
import { isDocumentPath } from '@/lib/document-scope'
import { pathHref } from '@/lib/path-href'
import { deletePaths, cn } from '@/lib/utils'

interface FolderTreeProps {
  nodes: TreeNode[]
  /** Filter by name; folders that lead to a match are kept. */
  filter?: string
  /** Repository folder the tree was loaded from, e.g. `skills`. */
  root?: string
  /** Called after an item was deleted, to load the tree again. */
  onChange?: () => void
}

/** The item the delete dialog is about. */
interface DeleteTarget {
  node: TreeNode
  type: 'file' | 'directory'
}

/** The delete of a selection: a list of paths, no single item. */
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

/** Number of files in a folder and in everything below it. */
export function countFiles(node: TreeNode): number {
  if (node.type === 'file') return 1
  return (node.children ?? []).reduce((sum, child) => sum + countFiles(child), 0)
}

/**
 * Folder navigation: folders open and close, files link to the editor.
 * Used by the file list, skills and research.
 *
 * Every row, folder or file, lights up on hover and carries a trash can
 * that deletes the item after a confirmation.
 *
 * The folders of the first level start out open, deeper ones stay closed
 * until they are clicked.
 */
export function FolderTree({ nodes, filter = '', root = '', onChange }: FolderTreeProps) {
  // Explicit open/closed decisions of the user. A folder without an entry
  // follows its default: the first level is open, deeper levels are closed.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [targetToDelete, setTargetToDelete] = useState<DeleteTarget | null>(null)
  const [selectionToDelete, setSelectionToDelete] = useState<DeleteSelection | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [sortByTimestamp, setSortByTimestamp] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const hasSelection = selected.length > 0

  // The escape key clears the selection.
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

  /** Path of a node in the repository, with the root folder in front. */
  const repoPath = (path: string) => (root === '' ? path : `${root}/${path}`)

  function openDeleteDialog(node: TreeNode, type: 'file' | 'directory') {
    setDeleteError(null)
    // A selection wins: the trash can of any row deletes everything that is selected.
    if (hasSelection) {
      setTargetToDelete(null)
      setSelectionToDelete({ paths: selected })
    } else {
      setSelectionToDelete(null)
      setTargetToDelete({ node, type })
    }
    setIsDeleteDialogOpen(true)
  }

  /** A click on the row background selects the row; the name and the trash can do not. */
  function toggleSelection(path: string) {
    setSelected((previous) => previous.includes(path)
      ? previous.filter((item) => item !== path)
      : [...previous, path])
  }

  /** The row is selected when its path is in the selection. */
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
              // A done file stands on a lighter background; a selected row keeps
              // its own background.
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
        <button
          type="button"
          onClick={() => setSortByTimestamp((previous) => !previous)}
          aria-pressed={sortByTimestamp}
          className="ml-auto p-1 rounded-lg transition-opacity opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--nav-item-hover)]"
          title={sortByTimestamp ? 'Sort files by name' : 'Sort files by modification time'}
          aria-label={sortByTimestamp ? 'Sort files by name' : 'Sort files by modification time'}
        >
          <ArrowDownWideNarrow size={14} style={{ color: sortByTimestamp ? 'var(--accent-text)' : 'var(--text-muted)' }} />
        </button>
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
