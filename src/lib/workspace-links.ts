/** Folders with a dedicated page link there; the rest open the file browser. */
const FOLDER_VIEWS: Record<string, string> = {
  projects: '/projects',
  inbox: '/inbox',
  research: '/research',
  skills: '/skills',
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
