import { pathHref } from './path-href'

/**
 * A folder of the repository opens inside the file explorer.
 *
 * The sidebar menu keeps its own entries for the workspace folders (see
 * `src/lib/navigation-spec.ts`); only a click inside the file explorer stays
 * in the file explorer.
 */
export function folderHref(name: string): string {
  return pathHref('/file-explorer', name)
}

export function folderLabel(name: string): string {
  return name
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
