
export function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function decodeRoutePath(path: string): string {
  return path.split('/').map(decodePathSegment).join('/')
}

export function pathFromRoute(pathname: string | null, prefix: string): string {
  if (!pathname) return ''
  const rest = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname
  return decodeRoutePath(rest.replace(/^\/+/, ''))
}

export function encodePathSegments(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}
