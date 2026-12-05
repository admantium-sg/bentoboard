'use client'

import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

interface DeleteDialogProps {
  /** The dialog is only rendered when this is true. */
  isOpen: boolean
  /** Close the dialog without deleting. */
  onClose: () => void
  /** Delete the item. Called after the confirmation. */
  onConfirm: () => void
  /** Name of the item, e.g. `research` or `notes.md`. */
  name: string
  /** What is deleted: a single file or a folder with its content. */
  type: 'file' | 'directory'
  /** Number of files inside the folder. */
  fileCount?: number
  /** True while the delete request runs. */
  isDeleting?: boolean
  /** An extra warning, e.g. about unsaved changes. */
  note?: string
  /** The dialog is about a selection, not about a single item. */
  bulk?: boolean
}

/**
 * The warning before a file or a folder is deleted.
 * The delete happens only after the confirmation; cancelling changes nothing.
 */
export function DeleteDialog({
  isOpen,
  onClose,
  onConfirm,
  name,
  type,
  fileCount = 0,
  isDeleting = false,
  note,
  bulk = false,
}: DeleteDialogProps) {
  const isFolder = type === 'directory'
  const title = bulk ? 'Delete selection' : isFolder ? 'Delete folder' : 'Delete file'
  const description = bulk
    ? 'Do you want to delete selected files/folders?'
    : isFolder
      ? fileCount > 0
        ? `This deletes the folder "${name}" and the ${fileCount} ${fileCount === 1 ? 'file' : 'files'} in it.`
        : `This deletes the folder "${name}" and everything in it.`
      : `This deletes the file "${name}".`

  return (
    <Dialog isOpen={isOpen} onClose={onClose} title={title} description={description}>
      <div className="space-y-4">
        {!bulk && (
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Are you sure you want to delete <strong>{name}</strong>?
          </p>
        )}
        {note !== undefined && (
          <p className="text-[13px]" style={{ color: 'var(--text-danger, #f87171)' }}>
            {note}
          </p>
        )}
        <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
          The deletion is committed to the repository. The history of the repository keeps the file.
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={isDeleting}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onConfirm}
            loading={isDeleting}
            disabled={isDeleting}
          >
            Delete
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
