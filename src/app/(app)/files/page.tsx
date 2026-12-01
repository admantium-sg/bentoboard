'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen, Search } from 'lucide-react'

import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { countTree, filterTree, type TreeNode } from '@/lib/file-tree'
import { pathHref } from '@/lib/path-href'

function formatSize(size: number | undefined): string {
  if (size === undefined) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} kB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

interface TreeRowsProps {
  nodes: TreeNode[]
  depth: number
  expanded: Set<string>
  onToggle: (path: string) => void
}

function TreeRows({ nodes, depth, expanded, onToggle }: TreeRowsProps) {
  return (
    <>
      {nodes.map((node) => {
        if (node.type === 'file') {
          return (
            <div
              key={node.path}
              className="flex items-center gap-2 py-1.5 pr-3"
              style={{ paddingLeft: `${depth * 16 + 8}px` }}
            >
              <FileText size={15} strokeWidth={1.6} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
              <Link
                href={pathHref('/docs', node.path)}
                className="text-[13px] truncate hover:underline"
                style={{ color: 'var(--text-primary)' }}
              >
                {node.name}
              </Link>
              <span className="text-[11px] font-mono ml-auto flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
                {formatSize(node.size)}
              </span>
            </div>
          )
        }

        const isOpen = expanded.has(node.path)
        const children = node.children ?? []
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => onToggle(node.path)}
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
            {isOpen && <TreeRows nodes={children} depth={depth + 1} expanded={expanded} onToggle={onToggle} />}
          </div>
        )
      })}
    </>
  )
}

export default function FilesPage() {
  const [tree, setTree] = useState<TreeNode[]>([])
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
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

        const folders = nodes.filter((node): node is TreeNode =>
          typeof node === 'object' && node !== null &&
          'path' in node && typeof node.path === 'string' &&
          'type' in node && node.type === 'directory'
        )

        setTree(nodes as TreeNode[])
        setExpanded(new Set(folders.map((folder) => folder.path)))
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

  const visible = useMemo(() => filterTree(tree, filter), [tree, filter])
  const counts = useMemo(() => countTree(visible), [visible])

  const toggle = (path: string) => {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader
        title="Files"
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

      {!isLoading && error === null && tree.length === 0 && (
        <EmptyState
          title="The repository is empty"
          description="Connect a repository with content, or commit something first."
        />
      )}

      {!isLoading && error === null && tree.length > 0 && (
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
            <TreeRows nodes={visible} depth={0} expanded={expanded} onToggle={toggle} />
          </div>
        </div>
      )}
    </div>
  )
}
