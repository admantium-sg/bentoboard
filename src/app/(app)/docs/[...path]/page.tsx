'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useBentoStore } from '@/lib/store'

import { Button } from '@/components/ui/Button'
import { DeleteDialog } from '@/components/files/DeleteDialog'
import { ImagePicker } from '@/components/files/ImagePicker'
import { AttachmentThumbnail } from '@/components/files/AttachmentThumbnail'
import { Dialog } from '@/components/ui/Dialog'
import { ShortcutHint } from '@/components/ui/ShortcutHint'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { MarkdownView } from '@/components/markdown/MarkdownView'
import { ChevronLeft, Check, Image as ImageIcon, RotateCcw, Trash2 } from 'lucide-react'
import { pathHref } from '@/lib/path-href'
import { categoryOfPath } from '@/lib/board'
import { encodePathSegments, pathFromRoute } from '@/lib/path-decode'
import { deletePaths } from '@/lib/utils'
import { lastExplorerPath } from '@/lib/explorer-path'
import { isDoneContent, markDoneContent, markOpenContent } from '@/lib/done-marker'
import { toggleTaskLine } from '@/lib/task-list'
import { imageAnchor, imageExtension } from '@/lib/image-assets'
import { refusedImages, uploadImage } from '@/lib/image-upload'
import { confirmDiscardOfUnsavedChanges } from '@/lib/unsaved-changes'

interface DocumentImage {
  path: string
  name: string
  size: number
}

export default function DocEditorPage() {
  const pathname = usePathname()
  const router = useRouter()
  const path = pathFromRoute(pathname, '/docs')
  const encodedPath = path ? encodePathSegments(path) : ''
  const [content, setContent] = useState('')
  const [originalContent, setOriginalContent] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [title, setTitle] = useState('')
  const upsertDoc = useBentoStore((s) => s.upsertDoc)
  const { error, showError, dismissError } = useErrorPopup()
  const [expectedHash, setExpectedHash] = useState<string | null>(null)
  const [isDone, setIsDone] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [images, setImages] = useState<DocumentImage[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const [persistedUpload, setPersistedUpload] = useState(false)
  const [uploading, setUploading] = useState<{ name: string; index: number; total: number } | null>(null)
  const [uploadMessage, setUploadMessage] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [deletingImage, setDeletingImage] = useState<string | null>(null)
  const [isAttachmentsOpen, setIsAttachmentsOpen] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function dialogOfTheViewIsOpen(): boolean {
    return isAttachmentsOpen || isDeleteDialogOpen
  }

  useEffect(() => {
    if (!path) return
    const docPath = path
    const controller = new AbortController()

    async function fetchDoc() {
      setIsLoading(true)
      try {
        const res = await fetch(`/api/docs/${encodedPath}`, { signal: controller.signal })
        if (!res.ok) throw new Error('Failed to fetch doc')
        const data = await res.json()
        if (controller.signal.aborted) return
        const loaded = data.content || ''
        setContent(loaded)
        setOriginalContent(loaded)
        setPersistedUpload(false)
        setExpectedHash(data.hash ?? null)
        setIsDone(isDoneContent(loaded))
        setTitle(data.title || docPath.split('/').pop() || 'Untitled')
      } catch (fetchError) {
        if (!controller.signal.aborted) {
          console.error('Failed to fetch doc:', fetchError)
          showError('Failed to load document')
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    fetchDoc()
    return () => controller.abort()
  }, [path, encodedPath, showError, reloadToken])

  async function refreshImages() {
    if (!path) return
    try {
      const res = await fetch(`/api/fs/images?document=${encodeURIComponent(path)}`)
      if (!res.ok) return
      const data = await res.json()
      setImages(Array.isArray(data.images) ? (data.images as DocumentImage[]) : [])
    } catch (error) {
      console.error('Failed to load the images of the document:', error)
    }
  }

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    fetch(`/api/fs/images?document=${encodeURIComponent(path)}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted) return
        setImages(data && Array.isArray(data.images) ? (data.images as DocumentImage[]) : [])
      })
      .catch((error) => {
        if (!controller.signal.aborted) console.error('Failed to load the images of the document:', error)
      })
    return () => controller.abort()
  }, [path])

  async function storeImages(files: File[]) {
    if (!path) return

    const refused = refusedImages(files)
    if (refused.length > 0) {
      showError(`Only PNG and JPEG images are supported: ${refused.join(', ')}`)
    }
    const images = files.filter((file) => imageExtension(file.name) !== null)
    if (images.length === 0) return

    let cursor = textareaRef.current?.selectionStart ?? content.length
    let text = content
    let hash = expectedHash
    let stored = 0
    let written = false
    setIsUploading(true)
    setUploadMessage(null)
    try {
      for (const [index, file] of images.entries()) {
        setUploading({ name: file.name, index: index + 1, total: images.length })
        const alt = file.name.replace(/\.[^.]+$/, '')
        const before = text.slice(0, cursor)
        const after = text.slice(cursor)
        const uploaded = await uploadImage(path, file, {
          before,
          after,
          alt,
          expectedHash: hash ?? undefined,
        })
        const anchor = imageAnchor(alt, uploaded.link)
        text = uploaded.content ?? before + anchor + after
        cursor += anchor.length
        if (uploaded.hash !== null) hash = uploaded.hash
        if (uploaded.content !== null) written = true
        stored += 1
      }
      setContent(text)
      if (written) {
        setOriginalContent(text)
        setPersistedUpload(true)
      }
      setIsEditing(true)
      if (hash !== null) setExpectedHash(hash)
      await refreshImages()
      setUploadMessage(`${stored} image${stored === 1 ? '' : 's'} stored`)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to upload the image')
    } finally {
      setIsUploading(false)
      setUploading(null)
    }
  }

  function handlePageDragOver(event: React.DragEvent<HTMLDivElement>) {
    const types = Array.from(event.dataTransfer?.types ?? [])
    if (!types.includes('Files')) return
    event.preventDefault()
    setIsDragging(true)
  }

  function handlePageDragLeave(event: React.DragEvent<HTMLDivElement>) {
    const target = event.relatedTarget
    if (target !== null && event.currentTarget.contains(target as Node)) return
    setIsDragging(false)
  }

  function handlePageDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (files.length === 0) return
    void storeImages(files)
  }

  async function handleDeleteImage(image: DocumentImage) {
    if (!path) return
    setDeletingImage(image.path)
    try {
      const res = await fetch('/api/fs/images', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document: path,
          image: image.path,
          content,
          expectedHash,
        }),
      })
      if (res.status === 409) {
        const data = await res.json().catch(() => ({}))
        showError(data.message || 'Document changed since you started editing')
        return
      }
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        const reason = data && typeof data.error === 'string' ? data.error : null
        throw new Error(reason ?? `Failed to delete the image (${res.status})`)
      }
      const data = await res.json()
      if (typeof data.content === 'string') {
        setContent(data.content)
        setOriginalContent(data.content)
      }
      setPersistedUpload(false)
      if (typeof data.hash === 'string') setExpectedHash(data.hash)
      await refreshImages()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete the image')
    } finally {
      setDeletingImage(null)
    }
  }

  async function handleMarkDone() {
    if (!path) return
    try {
      const res = await fetch('/api/leave-tracker/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'done', path }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        const reason = data && typeof data.error === 'string' ? data.error : null
        throw new Error(reason ?? `Failed to mark done (${res.status})`)
      }
      const marked = markDoneContent(content)
      setContent(marked)
      setOriginalContent(marked)
      setPersistedUpload(false)
      setIsDone(true)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to mark done')
    }
  }

  async function handleMarkOpen() {
    if (!path) return
    try {
      const res = await fetch('/api/leave-tracker/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open', path }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        const reason = data && typeof data.error === 'string' ? data.error : null
        throw new Error(reason ?? `Failed to mark open (${res.status})`)
      }
      const opened = markOpenContent(content)
      setContent(opened)
      setOriginalContent(opened)
      setPersistedUpload(false)
      setIsDone(false)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to mark open')
    }
  }

  const pathSegments = path ? path.split('/') : []
  const baseCategory = (path ? categoryOfPath(path) : '') || 'docs'
  const backLabel = baseCategory.charAt(0).toUpperCase() + baseCategory.slice(1)

  function handleBack() {
    if (!confirmDiscardOfUnsavedChanges(unsavedChanges)) return
    if (window.history.length > 1) {
      router.back()
    } else {
      router.push('/file-explorer')
    }
  }

  async function handleSave() {
    if (!path) return
    setIsSaving(true)
    try {
      const res = await fetch(`/api/docs/${encodedPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, expectedHash }),
      })

      if (res.status === 409) {
        const data = await res.json().catch(() => ({}))
        showError(data.message || 'Document changed since you started editing')
        return
      }
      if (!res.ok) throw new Error('Failed to save')

      const data = await res.json().catch(() => ({}))
      setExpectedHash(data.hash ?? null)
      setOriginalContent(content)
      setPersistedUpload(false)
      upsertDoc({
        path,
        title,
        content,
        category: baseCategory,
        project: pathSegments.length > 1 ? pathSegments[1] : 'general',
        modifiedAt: new Date().toISOString(),
      })
      setIsEditing(false)
    } catch (saveError) {
      showError(saveError instanceof Error ? saveError.message : 'Failed to save')
    } finally {
      setIsSaving(false)
    }
  }

  function handleCancel() {
    if (isSaving) return
    setContent(originalContent)
    setPersistedUpload(false)
    setIsEditing(false)
  }

  async function handleToggleTask(line: number) {
    if (!path) return
    const next = toggleTaskLine(content, line)
    if (next === null) return

    setIsSaving(true)
    try {
      const res = await fetch(`/api/docs/${encodedPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: next, expectedHash }),
      })

      if (res.status === 409) {
        const data = await res.json().catch(() => ({}))
        showError(data.message || 'Document changed since you started editing')
        setReloadToken((token) => token + 1)
        return
      }
      if (!res.ok) throw new Error('Failed to save')

      const data = await res.json().catch(() => ({}))
      setContent(next)
      setOriginalContent(next)
      setPersistedUpload(false)
      if (typeof data.hash === 'string') setExpectedHash(data.hash)
      upsertDoc({
        path,
        title,
        content: next,
        category: baseCategory,
        project: pathSegments.length > 1 ? pathSegments[1] : 'general',
        modifiedAt: new Date().toISOString(),
      })
    } catch (saveError) {
      showError(saveError instanceof Error ? saveError.message : 'Failed to save')
    } finally {
      setIsSaving(false)
    }
  }

  const parentPath = pathSegments.slice(0, -1).join('/')

  async function handleDelete() {
    if (!path) return
    setIsDeleting(true)
    try {
      await deletePaths([path])
      setIsDeleteDialogOpen(false)
      router.push(lastExplorerPath(parentPath === '' ? '/file-explorer' : pathHref('/file-explorer', parentPath)))
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete the file')
    } finally {
      setIsDeleting(false)
    }
  }

  const unsavedChanges = content !== originalContent
  const canSave = unsavedChanges || persistedUpload

  const handleShortcutOfTheDocumentView = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey) return
    if (dialogOfTheViewIsOpen()) return
    if (isLoading) return

    if (event.key === 'Enter') {
      if (!event.altKey) return
      if (!isEditing) return
      event.preventDefault()
      if (isSaving || !canSave) return
      void handleSave()
      return
    }

    if (event.key === 'Escape') {
      if (!isEditing) return
      if (isSaving) return
      event.preventDefault()
      if (!confirmDiscardOfUnsavedChanges(unsavedChanges)) return
      handleCancel()
      return
    }

    if (event.key.toLowerCase() !== 'e') return
    if (isEditing) return
    const target = event.target
    if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable]')) return
    event.preventDefault()
    setIsEditing(true)
  })

  useEffect(() => {
    if (isEditing) textareaRef.current?.focus()
  }, [isEditing])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      handleShortcutOfTheDocumentView(event)
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  if (isLoading) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <div className="glass-card p-12 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)] mx-auto"></div>
          <p className="mt-4" style={{ color: 'var(--text-muted)' }}>Loading document...</p>
        </div>
      </div>
    )
  }

  return (
    <div
      className="animate-fade-in max-w-5xl relative"
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handlePageDrop}
    >
      {isDragging && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center pointer-events-none rounded-xl"
          style={{ background: 'var(--glass-bg)', border: '2px dashed var(--accent)' }}
        >
          <p className="text-[14px]" style={{ color: 'var(--text-primary)' }}>
            Drop the image here
          </p>
        </div>
      )}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={handleBack}
          className="glass-card-flat px-3 py-2 flex items-center gap-2 text-[14px] hover:opacity-80 transition-opacity cursor-pointer"
        >
          <ChevronLeft size={16} />
          <span>Back{backLabel ? ` to ${backLabel}` : ''}</span>
        </button>

        <div className="flex items-center gap-2">
          <ImagePicker
            files={[]}
            onChange={(files) => {
              void storeImages(files)
            }}
            label="Add image"
          />
          <Button
            variant="ghost"
            size="sm"
            icon={<ImageIcon size={14} />}
            onClick={() => setIsAttachmentsOpen(true)}
            title="The images of this document"
          >
            Images ({images.length})
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 size={14} />}
            onClick={() => setIsDeleteDialogOpen(true)}
            title="Delete this file"
          >
            Delete
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Check size={14} />}
            onClick={isDone ? handleMarkOpen : handleMarkDone}
            aria-pressed={isDone}
            title={isDone ? 'Mark as not done' : 'Mark as done'}
            style={isDone ? { background: 'var(--glass-bg-flat)', color: 'var(--success)' } : undefined}
            className={isDone ? 'enabled:hover:opacity-80' : undefined}
          >
            {isDone ? 'Done' : 'Mark Done'}
          </Button>
          {isEditing ? (
            <>
              <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={handleCancel}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={isSaving ? undefined : <Check size={14} />}
                onClick={handleSave}
                disabled={isSaving || !canSave}
                title="Save the document (Alt+Enter)"
              >
                {isSaving ? 'Saving...' : <>Save <ShortcutHint keys="Alt+Enter" /></>}
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsEditing(true)}
              title="Edit the document (E)"
            >
              Edit <ShortcutHint keys="E" />
            </Button>
          )}
        </div>
      </div>

      {(isUploading || uploadMessage !== null) && (
        <p role="status" className="mb-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {isUploading
            ? `Storing ${uploading?.name ?? 'the image'}… (${uploading?.index ?? 1} of ${uploading?.total ?? 1})`
            : uploadMessage}
        </p>
      )}

      <div className="mb-4">
        <p className="text-[12px] font-mono" style={{ color: 'var(--text-muted)' }}>
          {path}
        </p>
      </div>

      {images.length > 0 && (
        <div className="glass-card p-3 mb-4" aria-label="Images">
          <p className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Images
          </p>
          <ul className="mt-2 space-y-2">
            {images.map((image) => (
              <li key={image.path} className="flex items-center gap-3">
                <AttachmentThumbnail path={image.path} name={image.name} />
                <span className="flex-1 text-[13px] truncate" style={{ color: 'var(--text-secondary)' }}>
                  {image.name}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 size={14} />}
                  onClick={() => handleDeleteImage(image)}
                  disabled={deletingImage === image.path}
                  aria-label={`Delete ${image.name}`}
                  title="Delete the image"
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isEditing ? (
        <div className="space-y-4">
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="input-glass w-full min-h-[500px] font-mono text-[13px] leading-relaxed p-4"
            style={isDragging ? { borderColor: 'var(--accent)' } : undefined}
            placeholder="Enter markdown content..."
          />
          <div
            className="glass-card p-4 text-[13px]"
            style={{ color: 'var(--text-muted)' }}
          >
            Tip: Use markdown syntax for formatting.
          </div>
        </div>
      ) : (
        <div className="glass-card p-6">
          <div className="prose-bentoboard">
            <MarkdownView
              content={content}
              documentPath={path}
              onToggleTask={(line) => void handleToggleTask(line)}
            />
          </div>
        </div>
      )}
      <ErrorPopup error={error} onDismiss={dismissError} />
      <Dialog
        isOpen={isAttachmentsOpen}
        onClose={() => setIsAttachmentsOpen(false)}
        title="Attachments"
        description="The images of this document"
      >
        {images.length === 0 ? (
          <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
            The document has no images.
          </p>
        ) : (
          <ul className="space-y-2">
            {images.map((image) => (
              <li key={image.path} className="flex items-center gap-3">
                <AttachmentThumbnail path={image.path} name={image.name} />
                <span className="flex-1 text-[13px] truncate" style={{ color: 'var(--text-secondary)' }}>
                  {image.name}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 size={14} />}
                  onClick={() => handleDeleteImage(image)}
                  disabled={deletingImage === image.path}
                  aria-label={`Delete ${image.name}`}
                  title="Delete the image"
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
      <DeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        name={path ? (path.split('/').pop() ?? path) : ''}
        type="file"
        isDeleting={isDeleting}
        note={unsavedChanges ? 'The unsaved changes are lost with the file.' : undefined}
      />
    </div>
  )
}
