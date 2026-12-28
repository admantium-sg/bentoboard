

function baseName(filePath: string): string {
  const index = filePath.lastIndexOf('/')
  return index === -1 ? filePath : filePath.slice(index + 1)
}

function dirName(filePath: string): string {
  const index = filePath.lastIndexOf('/')
  return index === -1 ? '.' : filePath.slice(0, index)
}

function extensionOf(fileName: string): string {
  const name = baseName(fileName)
  const index = name.lastIndexOf('.')
  return index <= 0 ? '' : name.slice(index).toLowerCase()
}

function stemOf(fileName: string): string {
  const name = baseName(fileName)
  const extension = extensionOf(name)
  return extension === '' ? name : name.slice(0, name.length - extension.length)
}

export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg']

export const MAX_IMAGE_SIZE = 10 * 1024 * 1024

export function imageExtension(fileName: string): string | null {
  const extension = extensionOf(fileName)
  return IMAGE_EXTENSIONS.includes(extension) ? extension : null
}

export function isImagePath(filePath: string): boolean {
  return imageExtension(filePath) !== null
}

export function assetsFolderFor(documentPath: string): string {
  const folder = dirName(documentPath)
  const base = stemOf(documentPath)
  return folder === '.' ? `${base}.assets` : `${folder}/${base}.assets`
}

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

export function imageLinkFor(documentPath: string, imagePath: string): string {
  const folder = dirName(documentPath)
  if (folder === '.') return imagePath
  return imagePath.startsWith(`${folder}/`) ? imagePath.slice(folder.length + 1) : imagePath
}

function pointsAt(target: string, imagePath: string, imageName: string): boolean {
  const clean = target.trim().replace(/^<|>$/g, '')
  if (clean === '') return false
  const name = baseName(clean)
  return clean === imagePath || clean === imageName || name === imageName
}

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

export function imageAnchor(alt: string, link: string): string {
  const label = alt.trim().replace(/[\[\]]/g, '') || 'image'
  return `![${label}](${link})`
}

export function withBlankLine(text: string): string {
  return text.endsWith('\n\n') ? text : `${text.replace(/\n+$/, '')}\n\n`
}
