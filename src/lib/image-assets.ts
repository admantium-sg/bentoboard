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

/**
 * The paths in the repository use `/` as the separator, so the helpers below
 * work in the browser as well as on the server — the module stays pure.
 */

/** The last part of a path: `notes/todo.md` → `todo.md`. */
function baseName(filePath: string): string {
  const index = filePath.lastIndexOf('/')
  return index === -1 ? filePath : filePath.slice(index + 1)
}

/** The folder of a path: `notes/todo.md` → `notes`, `todo.md` → `.`. */
function dirName(filePath: string): string {
  const index = filePath.lastIndexOf('/')
  return index === -1 ? '.' : filePath.slice(0, index)
}

/** The extension of a file name, with the dot: `photo.PNG` → `.png`. */
function extensionOf(fileName: string): string {
  const name = baseName(fileName)
  const index = name.lastIndexOf('.')
  return index <= 0 ? '' : name.slice(index).toLowerCase()
}

/** The name of a file without its extension. */
function stemOf(fileName: string): string {
  const name = baseName(fileName)
  const extension = extensionOf(name)
  return extension === '' ? name : name.slice(0, name.length - extension.length)
}

/** The image types the app takes. */
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg']

/** The maximum size of an image, in bytes. */
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024

/** The extension of a file name, when it is an image the app takes. */
export function imageExtension(fileName: string): string | null {
  const extension = extensionOf(fileName)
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
  const folder = dirName(documentPath)
  const base = stemOf(documentPath)
  return folder === '.' ? `${base}.assets` : `${folder}/${base}.assets`
}

/**
 * The name of an image inside the folder of a document.
 *
 * The name of the file is kept where it can be, the rest is replaced. A name
 * that is taken gets a number, so an upload never overwrites an image.
 */
export function imageFileName(fileName: string, taken: string[] = []): string {
  const extension = imageExtension(fileName) ?? '.png'
  const raw = stemOf(fileName)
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
  const folder = dirName(documentPath)
  if (folder === '.') return imagePath
  return imagePath.startsWith(`${folder}/`) ? imagePath.slice(folder.length + 1) : imagePath
}

/** Does the target of a markdown link point at the image? */
function pointsAt(target: string, imagePath: string, imageName: string): boolean {
  const clean = target.trim().replace(/^<|>$/g, '')
  if (clean === '') return false
  const name = baseName(clean)
  return clean === imagePath || clean === imageName || name === imageName
}

/**
 * The document without the references to an image.
 *
 * Every markdown image and link that points at the image is gone, and so is the
 * reference definition of the image. The rest of the document is untouched.
 */
export function stripImageReferences(content: string, imagePath: string): string {
  const imageName = baseName(imagePath)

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

/**
 * The text with a blank line at the end.
 *
 * The anchor of a picture goes into its own paragraph: the text before it ends
 * with a blank line.
 */
export function withBlankLine(text: string): string {
  return text.endsWith('\n\n') ? text : `${text.replace(/\n+$/, '')}\n\n`
}
