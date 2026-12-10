/**
 * The images of a document.
 *
 * An image that is dropped on a document is stored in a folder next to it: the
 * sibling `<name>.assets/`. The image travels with its document, the anchor in
 * the markdown is relative to the document, so the document stays portable.
 *
 * The module is pure: the rules of the names, of the sizes and of the references
 * are the same on the server and in the tests.
 */

import path from 'node:path'

/** The image types the app takes. */
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg']

/** The maximum size of an image, in bytes. */
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024

/** The extension of a file name, when it is an image the app takes. */
export function imageExtension(fileName: string): string | null {
  const extension = path.extname(fileName).toLowerCase()
  return IMAGE_EXTENSIONS.includes(extension) ? extension : null
}

/** Is the path the path of an image? */
export function isImagePath(filePath: string): boolean {
  return imageExtension(filePath) !== null
}

/**
 * The folder that holds the images of a document: a sibling of the document.
 *
 * `notes/todo.md` → `notes/todo.assets`
 */
export function assetsFolderFor(documentPath: string): string {
  const folder = path.dirname(documentPath)
  const base = path.basename(documentPath, path.extname(documentPath))
  return folder === '.' ? `${base}.assets` : path.join(folder, `${base}.assets`)
}

/**
 * The name of an image inside the folder of a document.
 *
 * The name of the file is kept where it can be, the rest is replaced. A name
 * that is taken gets a number, so an upload never overwrites an image.
 */
export function imageFileName(fileName: string, taken: string[] = []): string {
  const extension = imageExtension(fileName) ?? '.png'
  const raw = path.basename(fileName, path.extname(fileName))
  const slug = raw.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[-.]+|[-.]+$/g, '') || 'image'
  const candidate = `${slug}${extension}`
  if (!taken.includes(candidate)) return candidate
  for (let index = 1; index < 1000; index += 1) {
    const next = `${slug}-${index}${extension}`
    if (!taken.includes(next)) return next
  }
  return `${slug}-${taken.length}${extension}`
}

/** The link of an image in a document: the path relative to the document. */
export function imageLinkFor(documentPath: string, imagePath: string): string {
  const relative = path.relative(path.dirname(documentPath), imagePath)
  return relative.split(path.sep).join('/')
}

/** Does the target of a markdown link point at the image? */
function pointsAt(target: string, imagePath: string, imageName: string): boolean {
  const clean = target.trim().replace(/^<|>$/g, '')
  if (clean === '') return false
  const name = path.basename(clean)
  return clean === imagePath || clean === imageName || name === imageName
}

/**
 * The document without the references to an image.
 *
 * Every markdown image and link that points at the image is gone, and so is the
 * reference definition of the image. The rest of the document is untouched.
 */
export function stripImageReferences(content: string, imagePath: string): string {
  const imageName = path.basename(imagePath)

  const withoutImages = content.replace(
    /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g,
    (match, target: string) => (pointsAt(target, imagePath, imageName) ? '' : match)
  )
  const withoutLinks = withoutImages.replace(
    /\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g,
    (match, target: string) => (pointsAt(target, imagePath, imageName) ? '' : match)
  )
  return withoutLinks
    .split('\n')
    .filter((line) => {
      const definition = /^\s*\[[^\]]+\]:\s*<?([^>\s]+)>?.*$/.exec(line)
      if (definition === null) return true
      return !pointsAt(definition[1], imagePath, imageName)
    })
    .join('\n')
}

/** The markdown anchor of an image. */
export function imageAnchor(alt: string, link: string): string {
  const label = alt.trim().replace(/[\[\]]/g, '') || 'image'
  return `![${label}](${link})`
}
