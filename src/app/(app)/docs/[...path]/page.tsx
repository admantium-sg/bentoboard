'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { useBentoStore } from '@/lib/store'

import { Button } from '@/components/ui/Button'
import { DeleteDialog } from '@/components/files/DeleteDialog'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { MarkdownView } from '@/components/markdown/MarkdownView'
import { ChevronLeft, Check, RotateCcw, Trash2 } from 'lucide-react'
import { pathHref } from '@/lib/path-href'
import { categoryOfPath } from '@/lib/board'
import { encodePathSegments, pathFromRoute } from '@/lib/path-decode'
import { deletePaths } from '@/lib/utils'
import { lastExplorerPath } from '@/lib/explorer-path'
import { isDoneContent, markDoneContent, markOpenContent } from '@/lib/done-marker'
import { imageAnchor, imageExtension } from '@/lib/image-assets'

interface DocumentImage {
  path: string
  name: string
  size: number
}

/** The bytes of a file as base64, in chunks that do not blow the stack. */
async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  }
  return btoa(binary)
}

/** The text with the insertion at the given place. */
function insertAt(text: string, index: number, insertion: string): string {
  const at = Math.max(0, Math.min(index, text.length))
  return text.slice(0, at) + insertion + text.slice(at)
}

export default function DocEditorPage() {
  const pathname = usePathname()
  const router = useRouter()
  // The path of the file comes from the URL. Its segments are encoded there; decoding them once
  // gives the path in the repository, encoding them again gives the URL of the API.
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
  const [isDragging, setIsDragging] = useState(false)
  const [deletingImage, setDeletingImage] = useState<string | null>(null)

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
        setExpectedHash(data.hash ?? null)
        // The marker of a done file lives in its frontmatter.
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
  }, [path, encodedPath, showError])

  /** The images of the document: every image in the folder next to it. */
  async function refreshImages() {
    if (!path) return
    try {
      const res = await fetch(`/api/fs/images?document=${encodeURIComponent(path)}`)
      if (!res.ok) return
      const data = await res.json()
      setImages(Array.isArray(data.images) ? (data.images as DocumentImage[]) : [])
    } catch (error) {
      // The list of the images is not important enough to break the editor.
      console.error('Failed to load the images of the document:', error)
    }
  }

  useEffect(() => {
    if (!path) return
    // The images are loaded in the background: the editor does not wait for them.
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

  /** An image is dropped on the editor: it is stored and the anchor is inserted. */
  async function handleDrop(event: React.DragEvent<HTMLTextAreaElement>) {
    event.preventDefault()
    setIsDragging(false)
    if (!path) return
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (files.length === 0) return

    let index = event.currentTarget.selectionStart ?? content.length
    let text = content
    setIsUploading(true)
    try {
      for (const file of files) {
        if (imageExtension(file.name) === null) {
          showError(`Only PNG and JPEG images are supported: ${file.name}`)
          continue
        }
        const base64 = await toBase64(file)
        const res = await fetch('/api/fs/images', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ document: path, name: file.name, content: base64 }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => null)
          const reason = data && typeof data.error === 'string' ? data.error : null
          throw new Error(reason ?? `Failed to upload the image (${res.status})`)
        }
        const data = await res.json()
        const anchor = imageAnchor(file.name.replace(/\.[^.]+$/, ''), String(data.link ?? ''))
        text = insertAt(text, index, anchor)
        index += anchor.length
      }
      setContent(text)
      await refreshImages()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to upload the image')
    } finally {
      setIsUploading(false)
    }
  }

  /** An image is deleted: the file and every reference to it go away. */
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
        // The server says why it refused; a bare "failed" leaves the user without a reason.
        const data = await res.json().catch(() => null)
        const reason = data && typeof data.error === 'string' ? data.error : null
        throw new Error(reason ?? `Failed to mark done (${res.status})`)
      }
      // The marker is in the file now: the content of the editor follows it.
      const marked = markDoneContent(content)
      setContent(marked)
      setOriginalContent(marked)
      setIsDone(true)
    } catch (err) {
      // A failed request must be visible: without this the button looks dead.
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
        // The server says why it refused; a bare "failed" leaves the user without a reason.
        const data = await res.json().catch(() => null)
        const reason = data && typeof data.error === 'string' ? data.error : null
        throw new Error(reason ?? `Failed to mark open (${res.status})`)
      }
      // The marker is gone: the content of the editor follows it.
      const opened = markOpenContent(content)
      setContent(opened)
      setOriginalContent(opened)
      setIsDone(false)
    } catch (err) {
      // A failed request must be visible: without this the button looks dead.
      showError(err instanceof Error ? err.message : 'Failed to mark open')
    }
  }

  // Determine base path and category from the doc path
  const pathSegments = path ? path.split('/') : []
  const baseCategory = (path ? categoryOfPath(path) : '') || 'docs'
  const backLabel = baseCategory.charAt(0).toUpperCase() + baseCategory.slice(1)

  function handleBack() {
    if (hasChanges && !window.confirm('Discard unsaved changes?')) return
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
    setContent(originalContent)
    setIsEditing(false)
  }

  /** The folder the file lives in; the file view returns there after the delete. */
  const parentPath = pathSegments.slice(0, -1).join('/')

  async function handleDelete() {
    if (!path) return
    setIsDeleting(true)
    try {
      await deletePaths([path])
      setIsDeleteDialogOpen(false)
      // The user opened the file in a file browser: it is where the file view returns to.
      // Without a known browser the folder of the file is the way back.
      router.push(lastExplorerPath(parentPath === '' ? '/file-explorer' : pathHref('/file-explorer', parentPath)))
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete the file')
    } finally {
      setIsDeleting(false)
    }
  }

  const hasChanges = content !== originalContent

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
    <div className="animate-fade-in max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={handleBack}
          className="glass-card-flat px-3 py-2 flex items-center gap-2 text-[14px] hover:opacity-80 transition-opacity cursor-pointer"
        >
          <ChevronLeft size={16} />
          <span>Back{backLabel ? ` to ${backLabel}` : ''}</span>
        </button>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 size={14} />}
            onClick={() => setIsDeleteDialogOpen(true)}
            title="Delete this file"
          >
            Delete
          </Button>
          {/* One button, two appearances: the state of the file is in the button. */}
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
                disabled={isSaving || !hasChanges}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsEditing(true)}
            >
              Edit
            </Button>
          )}
        </div>
      </div>

      {/* Path */}
      <div className="mb-4">
        <p className="text-[12px] font-mono" style={{ color: 'var(--text-muted)' }}>
          {path}
        </p>
      </div>

      {/* The images of the document */}
      {images.length > 0 && (
        <div className="glass-card p-3 mb-4" aria-label="Images">
          <p className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Images
          </p>
          <ul className="mt-2 space-y-2">
            {images.map((image) => (
              <li key={image.path} className="flex items-center gap-3">
                <Image
                  src={`/api/fs/raw?path=${encodeURIComponent(image.path)}`}
                  alt={image.name}
                  width={48}
                  height={48}
                  unoptimized
                  className="rounded object-cover"
                  style={{ border: '1px solid var(--border-subtle)' }}
                />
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

      {/* Content */}
      {isEditing ? (
        <div className="space-y-4">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className="input-glass w-full min-h-[500px] font-mono text-[13px] leading-relaxed p-4"
            style={isDragging ? { borderColor: 'var(--accent)' } : undefined}
            placeholder="Enter markdown content..."
          />
          {isUploading && (
            <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              The image is being stored…
            </p>
          )}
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
            <MarkdownView content={content} />
          </div>
        </div>
      )}
      <ErrorPopup error={error} onDismiss={dismissError} />
      <DeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        name={path ? (path.split('/').pop() ?? path) : ''}
        type="file"
        isDeleting={isDeleting}
        note={hasChanges ? 'The unsaved changes are lost with the file.' : undefined}
      />
    </div>
  )
}
