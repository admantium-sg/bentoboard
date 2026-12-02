'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen } from 'lucide-react'

import { countTree, filterTree, type TreeNode } from '@/lib/file-tree'
import { pathHref } from '@/lib/path-href'

interface FolderTreeProps {
  nodes: TreeNode[]
  /** Filter by name; folders that lead to a match are kept. */
  filter?: string
  /** Repository folder the tree was loaded from, e.g. `skills`. */
  root?: string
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

/**
 * Folder navigation: folders open and close, files link to the editor.
 * Used by the file explorer, skills and research.
 *
 * The folders of the first level start out open, deeper ones stay closed
 * until they are clicked.
 */
export function FolderTree({ nodes, filter = '', root = '' }: FolderTreeProps) {
  // Explicit open/closed decisions of the user. A folder without an entry
  // follows its default: the first level is open, deeper levels are closed.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})

  const visible = useMemo(() => filterTree(nodes, filter), [nodes, filter])
  const counts = useMemo(() => countTree(visible), [visible])

  const toggle = (path: string, isOpen: boolean) => {
    setOverrides((previous) => ({ ...previous, [path]: !isOpen }))
  }

  /** Path of a node in the repository, with the root folder in front. */
  const repoPath = (path: string) => (root === '' ? path : `${root}/${path}`)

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
            className="flex items-center gap-2 py-1.5 pr-3"
            style={{ paddingLeft: `${depth * 16 + 8}px` }}
          >
            <FileText size={15} strokeWidth={1.6} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
            {isDocument(node.path) ? (
              <Link href={pathHref('/docs', repoPath(node.path))} className="truncate hover:underline">
                {label}
              </Link>
            ) : (
              label
            )}
            <span className="text-[11px] font-mono ml-auto flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
              {formatSize(node.size)}
            </span>
          </div>
        )
      }

      const isOpen = overrides[node.path] ?? depth === 0
      const children = node.children ?? []

      return (
        <div key={node.path}>
          <button
            type="button"
            onClick={() => toggle(node.path, isOpen)}
            className="w-full flex items-center gap-2 py-1.5 pr-3 text-left hover:bg-[var(--nav-item-hover)] rounded-lg transition-colors"
            style={{ paddingLeft: `${depth * 16 + 8}px` }}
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
            <span className="text-[11px] font-mono ml-auto flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
              {children.length}
            </span>
          </button>
          {isOpen && renderRows(children, depth + 1)}
        </div>
      )
    })
  }

  return (
    <div className="glass-card p-2">
      <div
        className="flex items-center gap-3 px-3 py-2 text-[11px] font-mono"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>{counts.folders} folders</span>
        <span>{counts.files} files</span>
        {filter.trim() !== '' && <span>{`filtered by "${filter.trim()}"`}</span>}
      </div>
      <div className="border-t" style={{ borderColor: 'var(--divider)' }}>
        {renderRows(visible, 0)}
      </div>
    </div>
  )
}
