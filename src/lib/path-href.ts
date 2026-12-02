/** Build an app link whose path segments are safe for `?` and `#` in file names. */
export function pathHref(base: string, path: string): string {
  return `${base}/${path.split('/').map(encodeURIComponent).join('/')}`
}
