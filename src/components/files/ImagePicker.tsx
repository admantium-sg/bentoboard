'use client'

import { useId } from 'react'
import { ImagePlus, X } from 'lucide-react'

interface ImagePickerProps {
  /** The images the user has picked. */
  files: File[]
  /** The picked images replace the list. */
  onChange: (files: File[]) => void
  /** The name of the button. */
  label?: string
  disabled?: boolean
}

/**
 * The picker of the images: a button that opens the file dialog of the
 * browser, hidden behind a label — the app had no file input at all.
 *
 * The picked images are held by the caller: the editor stores them at once,
 * the dialogs hold them until the file exists.
 */
export function ImagePicker({ files, onChange, label = 'Add image', disabled = false }: ImagePickerProps) {
  const inputId = useId()

  function pick(event: React.ChangeEvent<HTMLInputElement>): void {
    const picked = Array.from(event.target.files ?? [])
    // The input is emptied, so the same file can be picked again.
    event.target.value = ''
    if (picked.length === 0) return
    onChange([...files, ...picked])
  }

  return (
    <div className="space-y-2">
      <input
        id={inputId}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        className="hidden"
        onChange={pick}
        disabled={disabled}
      />
      <label
        htmlFor={inputId}
        aria-disabled={disabled}
        className={`inline-flex items-center justify-center gap-2 text-xs px-3 py-1.5 rounded-xl font-medium select-none transition-all duration-150 ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:bg-[var(--glass-bg-hover)]'}`}
        style={{ background: 'var(--glass-bg)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}
      >
        <ImagePlus size={14} />
        {label}
      </label>
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex items-center gap-2 text-[12px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, position) => position !== index))}
                aria-label={`Remove ${file.name}`}
                title="Remove the image"
                className="ml-auto p-1 rounded-lg hover:bg-[var(--nav-item-hover)]"
              >
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
