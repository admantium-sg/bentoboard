
import { imageExtension } from '@/lib/image-assets'

export async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  }
  return btoa(binary)
}

export interface DocumentWrite {
  before: string
  after: string
  alt: string
  expectedHash?: string
}

export interface UploadedImage {
  link: string
  hash: string | null
  content: string | null
}

export async function uploadImage(
  document: string,
  file: File,
  write?: DocumentWrite
): Promise<UploadedImage> {
  if (imageExtension(file.name) === null) {
    throw new Error(`Only PNG and JPEG images are supported: ${file.name}`)
  }

  const content = await toBase64(file)
  const res = await fetch('/api/fs/images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document, name: file.name, content, write }),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const reason = data && typeof data.error === 'string' ? data.error : null
    throw new Error(reason ?? `Failed to upload the image (${res.status})`)
  }

  const data = await res.json()
  return {
    link: String(data.link ?? ''),
    hash: typeof data.hash === 'string' ? data.hash : null,
    content: typeof data.content === 'string' ? data.content : null,
  }
}

export function refusedImages(files: File[]): string[] {
  return files.filter((file) => imageExtension(file.name) === null).map((file) => file.name)
}
