/** Folders with their own view; the rest open in the file browser. */
const FOLDER_VIEWS: Record<string, string> = {
  projects: '/projects',
  inbox: '/inbox',
  research: '/research',
  skills: '/skills',
}

/** Folders that carry a dedicated view of their own, in menu order. */
export const DEDICATED_VIEW_FOLDERS = ['inbox', 'skills', 'research']

export function isDedicatedView(name: string): boolean {
  return DEDICATED_VIEW_FOLDERS.includes(name)
}

export function folderHref(name: string): string {
  return FOLDER_VIEWS[name] ?? `/file-explorer/${name}`
}

export function folderLabel(name: string): string {
  return name
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
