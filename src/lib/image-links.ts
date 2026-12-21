/**
 * The links of the images in a markdown document.
 *
 * An image that belongs to a document is stored in the folder next to it, and the link
 * in the markdown is relative to the document: `note.assets/photo.png`. The browser
 * cannot read that link — it would ask the server for a route under the path of the
 * page, and that route does not exist. The resolver turns the link into the path of
 * the file in the repository; the raw route serves the bytes of it.
 *
 * The module is pure: the rules hold in the browser and in the tests.
 */

/** The route that serves the bytes of a file of the repository. */
export const RAW_ROUTE = '/api/fs/raw'

/**
 * Does the link point out of the repository?
 *
 * A link with a scheme (`https://…`, `data:…`) and a protocol-relative link
 * (`//host/…`) name something the repository does not hold.
 */
export function isExternalImageSource(src: string): boolean {
  return /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(src) || src.startsWith('//')
}

/**
 * The path of the image in the repository.
 *
 * The link is relative to the document, so it is resolved against the folder of the
 * document. The result stays inside the workspace folder of the document: a link that
 * climbs out of it (`../../etc/passwd`) is refused, and `null` says so.
 */
export function resolveImagePath(src: string, documentPath: string): string | null {
  const document = documentPath.split('/').filter((segment) => segment !== '')
  if (document.length === 0) return null

  // The workspace folder of the document: the link may not leave it.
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

/**
 * The source of the `img` element of a markdown picture.
 *
 * A link with a scheme and an absolute path stay as they are — the pictures of the web
 * keep working. A relative link becomes the raw route of the file in the repository.
 * `null` says that the link may not be read: the view shows the alt text instead.
 */
export function imageSource(src: string, documentPath?: string | null): string | null {
  const link = src.trim()
  if (link === '') return null
  if (isExternalImageSource(link) || link.startsWith('/')) return link
  if (documentPath === undefined || documentPath === null || documentPath === '') return link

  const resolved = resolveImagePath(link, documentPath)
  if (resolved === null) return null
  return `${RAW_ROUTE}?path=${encodeURIComponent(resolved)}`
}
