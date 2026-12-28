import { pathHref } from './path-href'

export function folderHref(name: string): string {
  return pathHref('/file-explorer', name)
}

export function folderLabel(name: string): string {
  return name
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
