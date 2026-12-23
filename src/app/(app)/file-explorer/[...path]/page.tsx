'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { pathHref } from '@/lib/path-href'
import { pathFromRoute } from '@/lib/path-decode'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { JsonViewer } from '@/components/ui/JsonViewer'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { ImagePicker } from '@/components/files/ImagePicker'
import { refusedImages, uploadImage } from '@/lib/image-upload'
import { imageAnchor, withBlankLine } from '@/lib/image-assets'
import { deletePaths, formatRelativeTime } from '@/lib/utils'
import { useExplorerPath } from '@/lib/use-explorer-path'
import { FileText, FolderOpen, ChevronRight, FolderPlus, FilePlus, Trash2, X, Circle, Check, RotateCcw } from 'lucide-react'

interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  modifiedAt: string
  children?: FileNode[]
}

interface LeaveEntry {
  path: string
  status: 'open' | 'done' | 'modified'
}

interface DeleteTarget {
  paths: string[]
  name: string
  type: 'file' | 'directory' | 'multiple'
}

export default function FileExplorerPage() {
  const pathname = usePathname()
  const router = useRouter()
  const [nodes, setNodes] = useState<FileNode[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isFolderDialogOpen, setIsFolderDialogOpen] = useState(false)
  const [isFileDialogOpen, setIsFileDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [newFileName, setNewFileName] = useState('')
  const [newFileContent, setNewFileContent] = useState('')
  const [newFileFiles, setNewFileFiles] = useState<File[]>([])
  const [isCreating, setIsCreating] = useState(false)
  const [itemToDelete, setItemToDelete] = useState<DeleteTarget | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [selectedItems, setSelectedItems] = useState<string[]>([])
  const [leaveEntries, setLeaveEntries] = useState<LeaveEntry[]>([])
  const [modifiedFile, setModifiedFile] = useState<LeaveEntry | null>(null)

  // Toggle selection for an item
  function toggleSelection(path: string) {
    setSelectedItems((prev) => prev.includes(path) ? prev.filter((item) => item !== path) : [...prev, path])
  }

  function toggleSelectAll(items: FileNode[]) {
    const allSelected = items.every((item) => selectedItems.includes(item.path))
    const itemPaths = items.map((item) => item.path)
    setSelectedItems((prev) => allSelected
      ? prev.filter((path) => !itemPaths.includes(path))
      : Array.from(new Set([...prev, ...itemPaths]))
    )
  }

  function clearSelection() {
    setSelectedItems([])
  }

  // Handle Escape key to clear selection
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && selectedItems.length > 0) {
        clearSelection()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedItems.length])

  // Extract the path of the folder from the URL
  // URL format: /file-explorer/{folder}/{subfolder}/{...}
  // The path of the folder comes from the URL: encoded there, decoded once here.
  const workspacePath = pathFromRoute(pathname, '/file-explorer')
  useExplorerPath(workspacePath === '' ? '/file-explorer' : pathHref('/file-explorer', workspacePath))

  useEffect(() => {
    async function fetchDirectory() {
      setIsLoading(true)
      setError(null)
      try {
        const res = await fetch(`/api/fs/file-explorer?path=${encodeURIComponent(workspacePath)}`)
        if (!res.ok) {
          const data = await res.json()
          setError(data.error || 'Failed to load directory')
          setNodes([])
          return
        }
        const data = await res.json()
        setNodes(data.entries || [])
      } catch (err) {
        console.error('Failed to fetch directory:', err)
        setError('Failed to load directory')
      } finally {
        setIsLoading(false)
      }
    }

    if (workspacePath) {
      fetchDirectory()
    }
  }, [workspacePath])

  // Fetch leave tracker entries
  useEffect(() => {
    async function fetchLeaveEntries() {
      setModifiedFile(null)
      try {
        const res = await fetch('/api/leave-tracker/scan', { method: 'POST' })
        if (!res.ok) return
        const data = await res.json()
        setLeaveEntries(data.entries || [])
        // Show the dialog for a modified file in the folder being opened.
        const inFolder = (entry: LeaveEntry) =>
          workspacePath === '' || entry.path.startsWith(`${workspacePath}/`)
        const modified = (data.entries || []).find((e: LeaveEntry) =>
          e.status === 'modified' && inFolder(e)
        )
        if (modified) setModifiedFile(modified)
      } catch (err) {
        console.error('Failed to fetch leave entries:', err)
      }
    }
    fetchLeaveEntries()
  }, [workspacePath])

  const directories = nodes.filter((n) => n.type === 'directory')
  const files = nodes.filter((n) => n.type === 'file')

  // Get leave status for a file path
  function getLeaveStatus(filePath: string): LeaveEntry['status'] | null {
    return leaveEntries.find((e) => e.path === filePath)?.status ?? null
  }

  // Leave status icon
  function LeaveStatusIcon({ status }: { status: LeaveEntry['status'] }) {
    if (status === 'done') return <Check size={12} className="flex-shrink-0" style={{ color: 'var(--success)' }} />
    if (status === 'modified') return <RotateCcw size={12} className="flex-shrink-0" style={{ color: 'var(--accent)' }} />
    return <Circle size={10} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
  }

  async function handleLeaveAction(action: 'open' | 'keep-done') {
    if (!modifiedFile) return
    try {
      const res = await fetch('/api/leave-tracker/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, path: modifiedFile.path }),
      })
      if (!res.ok) throw new Error('Failed to update leave status')
      setModifiedFile(null)
      // Refresh entries
      const scanRes = await fetch('/api/leave-tracker/scan', { method: 'POST' })
      if (scanRes.ok) {
        const data = await scanRes.json()
        setLeaveEntries(data.entries || [])
      }
    } catch (err) {
      console.error('Failed to update leave status:', err)
    }
  }

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return
    setIsCreating(true)
    setError(null)

    try {
      const folderPath = workspacePath ? `${workspacePath}/${newFolderName.trim().replace(/[^a-zA-Z0-9-_]/g, '')}` : newFolderName.trim().replace(/[^a-zA-Z0-9-_]/g, '')
      const res = await fetch('/api/fs/mkdir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: folderPath }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to create folder')
      }

      setIsFolderDialogOpen(false)
      setNewFolderName('')
      // Refresh the directory
      const listRes = await fetch(`/api/fs/file-explorer?path=${encodeURIComponent(workspacePath)}`)
      if (listRes.ok) {
        const data = await listRes.json()
        setNodes(data.entries || [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder')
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
      const filePath = workspacePath ? `${workspacePath}/${fileName}.md` : `${fileName}.md`
      const content = newFileContent || `# ${fileName}\n\n`
      const fullContent = content.startsWith('# ') ? content : `# ${fileName}\n\n${content}`

      const res = await fetch('/api/fs/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath, content: fullContent }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to create file')
      }

      // The attachments of the new file go into the assets folder of the file.
      const refused = refusedImages(newFileFiles)
      let failure: string | null = null
      if (refused.length > 0) {
        failure = `Only PNG and JPEG images are supported: ${refused.join(', ')}`
      }
      // The link of every picture goes into the new file: the file is written with
      // the anchor in the same write as the picture.
      let fileContent = fullContent
      for (const file of newFileFiles) {
        try {
          const alt = file.name.replace(/\.[^.]+$/, '')
          const uploaded = await uploadImage(filePath, file, { before: withBlankLine(fileContent), after: '', alt })
          fileContent = uploaded.content ?? withBlankLine(fileContent) + imageAnchor(alt, uploaded.link)
        } catch (cause) {
          failure = cause instanceof Error ? cause.message : 'Failed to upload the image'
        }
      }
      if (failure !== null) {
        // The dialog stays open: the user sees why the images are missing.
        setNotice(failure)
        return
      }

      setIsFileDialogOpen(false)
      setNewFileName('')
      setNewFileContent('')
      setNewFileFiles([])
      // Navigate to the new file
      router.push(`/docs/${filePath}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create file')
    } finally {
      setIsCreating(false)
    }
  }

  function openDeleteDialog(path: string, name: string, type: 'file' | 'directory') {
    setItemToDelete({ paths: [path], name, type })
    setIsDeleteDialogOpen(true)
  }

  async function handleDelete() {
    if (!itemToDelete) return
    setIsDeleting(true)
    setError(null)

    try {
      await deletePaths(itemToDelete.paths)

      setIsDeleteDialogOpen(false)
      setItemToDelete(null)
      clearSelection()
      // Refresh the directory
      const listRes = await fetch(`/api/fs/file-explorer?path=${encodeURIComponent(workspacePath)}`)
      if (listRes.ok) {
        const data = await listRes.json()
        setNodes(data.entries || [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete item')
    } finally {
      setIsDeleting(false)
    }
  }

  // Get selected count for display
  const selectedCount = selectedItems.length

  // Get breadcrumb parts
  const parts = workspacePath.split('/')

  if (isLoading) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <PageHeader title="Loading..." description="" />
        <div className="glass-card p-12 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)] mx-auto"></div>
          <p className="mt-4" style={{ color: 'var(--text-muted)' }}>Loading directory...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <PageHeader title="Error" description={error} />
        <div className="glass-card p-12 text-center" style={{ color: 'var(--text-muted)' }}>
          <p>{error}</p>
        </div>
      </div>
    )
  }

  const folderName = parts[parts.length - 1].split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

  // Check if this is a JSON file (not a directory)
  const isJsonFile = workspacePath.endsWith('.json')

  // If it's a JSON file, show the JsonViewer
  if (isJsonFile) {
    return <JsonViewer filePath={workspacePath} />
  }

  return (
    <div className="animate-fade-in max-w-5xl">
      {notice !== null && !isFileDialogOpen && (
        <p role="status" className="mb-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {notice}
        </p>
      )}
      <PageHeader
        title={folderName}
        description={`${nodes.length} items`}
        actions={
          <div className="flex items-center gap-2">
            {selectedCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                icon={<X size={14} />}
                onClick={clearSelection}
              >
                Clear ({selectedCount})
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={<Trash2 size={14} />}
              onClick={() => {
                if (selectedCount > 0) {
                  setItemToDelete({ paths: selectedItems, name: `${selectedCount} items`, type: 'multiple' })
                  setIsDeleteDialogOpen(true)
                }
              }}
              disabled={selectedCount === 0}
              className={selectedCount > 0 ? 'text-red-400' : ''}
            >
              Delete Files{selectedCount > 0 ? ` (${selectedCount})` : ''}
            </Button>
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

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-[13px] mb-6" style={{ color: 'var(--text-muted)' }}>
        <Link href="/file-explorer" className="hover:underline">Workspace</Link>
        {parts.map((part, index) => {
          const isLast = index === parts.length - 1
          const href = `/file-explorer/${parts.slice(0, index + 1).join('/')}`
          return (
            <div key={index} className="flex items-center gap-2">
              <ChevronRight size={14} />
              {isLast ? (
                <span style={{ color: 'var(--text-primary)' }}>
                  {part.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
                </span>
              ) : (
                <Link href={href} className="hover:underline">
                  {part.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
                </Link>
              )}
            </div>
          )
        })}
      </div>

      {nodes.length === 0 ? (
        <EmptyState
          title="Empty folder"
          description="This folder is empty."
        />
      ) : (
        <div className="space-y-4">
          {/* Directories */}
          {directories.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium uppercase tracking-wider mb-3 px-1 flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={directories.length > 0 && directories.every((d) => selectedItems.includes(d.path))}
                  onChange={() => toggleSelectAll(directories)}
                  className="w-4 h-4 rounded border-[var(--border)] bg-transparent accent-[var(--accent)]"
                />
                Folders ({directories.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {directories.map((dir) => (
                  <div
                    key={dir.path}
                    className="glass-card p-4 flex items-center gap-3 hover:opacity-80 transition-opacity relative group"
                  >
                    <input
                      type="checkbox"
                      checked={selectedItems.includes(dir.path)}
                      onChange={() => toggleSelection(dir.path)}
                      className="w-4 h-4 rounded border-[var(--border)] bg-transparent accent-[var(--accent)] flex-shrink-0"
                    />
                    <Link
                      href={pathHref('/file-explorer', dir.path)}
                      className="flex items-center gap-3 flex-1 min-w-0"
                    >
                      <FolderOpen size={20} className="flex-shrink-0" style={{ color: 'var(--accent)' }} />
                      <div className="flex-1 min-w-0">
                        <h3 className="text-[14px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {dir.name.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
                        </h3>
                        <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          {formatRelativeTime(dir.modifiedAt)}
                        </p>
                      </div>
                      <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} />
                    </Link>
                    <button
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        openDeleteDialog(dir.path, dir.name, 'directory')
                      }}
                      className="p-1.5 rounded-lg hover:bg-red-500/20 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                      title="Delete folder"
                    >
                      <Trash2 size={14} style={{ color: 'var(--text-muted)' }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Files */}
          {files.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium uppercase tracking-wider mb-3 px-1 flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={files.length > 0 && files.every((f) => selectedItems.includes(f.path))}
                  onChange={() => toggleSelectAll(files)}
                  className="w-4 h-4 rounded border-[var(--border)] bg-transparent accent-[var(--accent)]"
                />
                Files ({files.length})
              </h3>
              <div className="space-y-2">
                {files.map((file) => {
                  const isMarkdown = file.name.endsWith('.md')
                  const isJson = file.name.endsWith('.json')
                  const href = isMarkdown ? `/docs/${file.path}` : isJson ? `/file-explorer/${file.path}` : '#'
                  const leaveStatus = getLeaveStatus(file.path)

                  return (
                    <div
                      key={file.path}
                      className="glass-card p-3 flex items-center gap-3 hover:opacity-80 transition-opacity relative group"
                    >
                      <input
                        type="checkbox"
                        checked={selectedItems.includes(file.path)}
                        onChange={() => toggleSelection(file.path)}
                        className="w-4 h-4 rounded border-[var(--border)] bg-transparent accent-[var(--accent)] flex-shrink-0"
                      />
                      <Link
                        href={href}
                        className="flex items-center gap-3 flex-1 min-w-0"
                      >
                        <FileText size={16} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                        {leaveStatus && (
                          <LeaveStatusIcon status={leaveStatus} />
                        )}
                        <div className="flex-1 min-w-0">
                          <h3 className="text-[14px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                            {file.name}
                          </h3>
                          <div className="flex items-center gap-3 mt-0.5">
                            <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                              {file.size ? `${(file.size / 1024).toFixed(1)} KB` : ''}
                            </span>
                            <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                              {formatRelativeTime(file.modifiedAt)}
                            </span>
                          </div>
                        </div>
                        <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} />
                      </Link>
                      <button
                        onClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          openDeleteDialog(file.path, file.name, 'file')
                        }}
                        className="p-1.5 rounded-lg hover:bg-red-500/20 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                        title="Delete file"
                      >
                        <Trash2 size={14} style={{ color: 'var(--text-muted)' }} />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* New Folder Dialog */}
      <Dialog
        isOpen={isFolderDialogOpen}
        onClose={() => setIsFolderDialogOpen(false)}
        title="New Folder"
        description="Create a new folder in this directory"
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
              placeholder="my-folder"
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
        title="New File"
        description="Create a new markdown file (.md)"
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
              placeholder="my-file"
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
          {notice !== null && (
            <p role="status" className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {notice}
            </p>
          )}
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

      {/* Delete Confirmation Dialog */}
      <Dialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        title={itemToDelete?.type === 'multiple' ? 'Delete Items' : itemToDelete?.type === 'directory' ? 'Delete Folder' : 'Delete File'}
        description={
          itemToDelete?.type === 'multiple'
            ? `This will permanently delete ${selectedCount} items and all their contents.`
            : itemToDelete?.type === 'directory'
            ? 'This will permanently delete this folder and all its contents.'
            : 'This will permanently delete this file.'
        }
      >
        <div className="space-y-4">
          <p style={{ color: 'var(--text-muted)' }}>
            Are you sure you want to delete <strong>{itemToDelete?.type === 'multiple' ? `${selectedCount} items` : itemToDelete?.name}</strong>? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsDeleteDialogOpen(false)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleDelete}
              loading={isDeleting}
              disabled={isDeleting}
              className="bg-red-500 hover:bg-red-600 text-white"
            >
              Delete
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Modified File Dialog */}
      <Dialog
        isOpen={!!modifiedFile}
        onClose={() => setModifiedFile(null)}
        title="File Modified"
        description={`"${modifiedFile?.path}" was marked done but has since been updated.`}
      >
        <div className="space-y-4">
          <p style={{ color: 'var(--text-secondary)' }}>
            This file was marked as done but appears to have been modified since then.
            What would you like to do?
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setModifiedFile(null)}>
              Later
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleLeaveAction('open')}
            >
              Reopen (mark as open)
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleLeaveAction('keep-done')}
            >
              Keep Done
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
