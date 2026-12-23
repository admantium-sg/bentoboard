/**
 * The upload of an image into the assets folder of a document.
 *
 * The images are stored by the endpoint `POST /api/fs/images`: the file goes
 * into the sibling `<name>.assets/` folder and the endpoint answers with the
 * link of the image, relative to the document.
 *
 * The module is used by the document editor and by the dialogs that create a
 * file: the way in is the same everywhere.
 */

import { imageExtension } from '@/lib/image-assets'

/** The bytes of a file as base64, in chunks that do not blow the stack. */
export async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  }
  return btoa(binary)
}

/**
 * The write of the document that goes with an upload.
 *
 * The document is split around the place of the anchor: the server puts the
 * anchor of the picture between the two parts and writes the document in the
 * same commit as the picture.
 */
export interface DocumentWrite {
  before: string
  after: string
  alt: string
  expectedHash?: string
}

/** The answer of an upload: the link of the picture and the document it went into. */
export interface UploadedImage {
  /** The link of the picture, relative to the document. */
  link: string
  /** The hash of the document after the write; null when the document was not written. */
  hash: string | null
  /** The content of the document after the write; null when the document was not written. */
  content: string | null
}

/**
 * Store an image and return the link of it.
 *
 * The name of a file that is not a PNG or a JPEG is refused by name, so the
 * user knows which file was not stored.
 */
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

/** The names of the files that are not images. */
export function refusedImages(files: File[]): string[] {
  return files.filter((file) => imageExtension(file.name) === null).map((file) => file.name)
}
