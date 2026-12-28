
import { BOARD_ROOT, INBOX_ROOT, RESEARCH_ROOT, SKILLS_ROOT } from './board'

export type ViewMode =
  | 'flat-files'
  | 'folder-tree'
  | 'project-overview'
  | 'file-explorer'
  | 'settings'

export interface NavigationEntry {
  href: string
  label: string
  shortLabel?: string
  view: ViewMode
  folder: string
}

export const MENU: NavigationEntry[] = [
  { href: '/inbox', label: 'Inbox', view: 'flat-files', folder: INBOX_ROOT },
  { href: '/projects', label: 'Projects', view: 'project-overview', folder: BOARD_ROOT },
  { href: '/skills', label: 'Skills', view: 'folder-tree', folder: SKILLS_ROOT },
  { href: '/research', label: 'Research', view: 'folder-tree', folder: RESEARCH_ROOT },
]

export const FILE_LIST: NavigationEntry = {
  href: '/file-list',
  label: 'File List',
  shortLabel: 'List',
  view: 'folder-tree',
  folder: '',
}

export const FILE_EXPLORER: NavigationEntry = {
  href: '/file-explorer',
  label: 'File Explorer',
  shortLabel: 'Explorer',
  view: 'file-explorer',
  folder: '',
}

export const FOOTER: NavigationEntry = {
  href: '/settings',
  label: 'Settings',
  view: 'settings',
  folder: '',
}

export const REPOSITORY_FOLDERS = [BOARD_ROOT, RESEARCH_ROOT, INBOX_ROOT, SKILLS_ROOT]

export const ALL_ENTRIES: NavigationEntry[] = [...MENU, FILE_LIST, FILE_EXPLORER, FOOTER]

export const MOBILE_ENTRIES: NavigationEntry[] = [...MENU, FILE_LIST, FILE_EXPLORER]
