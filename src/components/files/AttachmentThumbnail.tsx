'use client'

import { useState } from 'react'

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
    <img
      className="h-12 w-12 shrink-0 rounded object-cover"
      style={{ border: '1px solid var(--border-subtle)' }}
      src={`/api/fs/raw?path=${encodeURIComponent(path)}`}
      alt={name}
      onError={() => setFailed(true)}
    />
  )
}
