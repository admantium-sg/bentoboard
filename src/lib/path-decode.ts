/**
 * Paths that come from the URL.
 *
 * A file name may hold characters that have to be encoded in a URL — a space, `#`, `?` or `%`.
 * The route hands the segments over in one of two forms: still encoded (`Agent%20Tools.md`) or
 * decoded (`Agent Tools.md`). Decoding them once gives the path of the file in the repository,
 * no matter which form the route used. Encoding them again — one level — gives the URL of the
 * API that reads the file.
 */

/** Decode a path segment once. A malformed escape is kept as it is. */
export function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** Decode a whole path, segment by segment. The separators stay separators. */
export function decodeRoutePath(path: string): string {
  return path.split('/').map(decodePathSegment).join('/')
}

/**
 * The path of a file from the pathname of the route.
 *
 * `pathname` is the URL of the browser, so its segments are encoded. The prefix of the route
 * (`/docs`, `/file-explorer`) is cut off and the rest is decoded once.
 */
export function pathFromRoute(pathname: string | null, prefix: string): string {
  if (!pathname) return ''
  const rest = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname
  return decodeRoutePath(rest.replace(/^\/+/, ''))
}

/** Encode a path for a URL: one encoding per segment, the separators stay separators. */
export function encodePathSegments(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}
