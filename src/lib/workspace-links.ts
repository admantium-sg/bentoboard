/** Folders with their own view; the rest open in the file browser. */
const FOLDER_VIEWS: Record<string, string> = {
  projects: '/projects',
}

export function folderHref(name: string): string {
  return FOLDER_VIEWS[name] ?? `/workspace/${name}`
}

export function folderLabel(name: string): string {
  return name
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
