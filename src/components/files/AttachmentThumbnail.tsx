'use client'

import { useState } from 'react'

/**
 * The thumbnail of an attachment of a document.
 *
 * The bytes come from the raw route of the repository. A picture that cannot be
 * read shows its name and the reason inside the box of the thumbnail — the box
 * keeps its size, the row does not become a column of wrapped text.
 */
export function AttachmentThumbnail({ path, name }: { path: string; name: string }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <span
        className="flex h-12 w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded border px-1 text-center"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        title={`The picture cannot be read: ${name}`}
      >
        <span className="w-full truncate text-[9px] leading-tight">{name}</span>
        <span className="text-[9px] leading-tight">no image</span>
      </span>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- the bytes come from the raw route of the repository, the image optimizer of Next does not read that route
    <img
      className="h-12 w-12 shrink-0 rounded object-cover"
      style={{ border: '1px solid var(--border-subtle)' }}
      src={`/api/fs/raw?path=${encodeURIComponent(path)}`}
      alt={name}
      onError={() => setFailed(true)}
    />
  )
}
