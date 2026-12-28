
export const RAW_ROUTE = '/api/fs/raw'

export function isExternalImageSource(src: string): boolean {
  return /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(src) || src.startsWith('//')
}

export function resolveImagePath(src: string, documentPath: string): string | null {
  const document = documentPath.split('/').filter((segment) => segment !== '')
  if (document.length === 0) return null

  const root = document[0]
  const segments = document.slice(0, -1)

  for (const segment of src.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (segments.length <= 1) return null
      segments.pop()
      continue
    }
    segments.push(segment)
  }

  if (segments.length === 0 || segments[0] !== root) return null
  return segments.join('/')
}

export function imageSource(src: string, documentPath?: string | null): string | null {
  const link = src.trim()
  if (link === '') return null
  if (isExternalImageSource(link) || link.startsWith('/')) return link
  if (documentPath === undefined || documentPath === null || documentPath === '') return link

  const resolved = resolveImagePath(link, documentPath)
  if (resolved === null) return null
  return `${RAW_ROUTE}?path=${encodeURIComponent(resolved)}`
}
