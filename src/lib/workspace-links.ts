/** Folders with a dedicated page link there; the rest open the file browser. */
const FOLDER_VIEWS: Record<string, string> = {
  kanban: '/projects',
  inbox: '/inbox',
  research: '/research',
  skills: '/skills',
}

export function folderHref(name: string): string {
  return FOLDER_VIEWS[name] ?? `/workspace/${name}`
}

export function folderLabel(name: string): string {
  if (name === 'kanban') return 'Projects'
  return name
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
