/**
 * The navigation spec of BentoBoard.
 *
 * This module is the single source of truth for the menu of the sidebar, the
 * mobile tab bar and the way each view presents the files of the repository.
 * `src/test/navigation-spec.test.tsx` is the quality gate: it fails when the
 * implementation drifts away from what is written down here.
 */

import { BOARD_ROOT, INBOX_ROOT, RESEARCH_ROOT, SKILLS_ROOT } from './board'

/** How a view presents the files of the repository. */
export type ViewMode =
  /** A plain list of files, without folders. */
  | 'flat-files'
  /** Folder navigation, folders open on a click. */
  | 'folder-tree'
  /** A list of projects, a click opens the kanban board of the project. */
  | 'project-overview'
  /** The file explorer: one folder at a time, with breadcrumb and actions. */
  | 'file-explorer'
  /** The settings of the app. */
  | 'settings'

export interface NavigationEntry {
  /** The route of the view. */
  href: string
  /** The label in the sidebar. */
  label: string
  /** The label in the mobile tab bar, when it is shorter. */
  shortLabel?: string
  /** How the view presents the files. */
  view: ViewMode
  /** The repository folder the view reads. Empty means the repository root. */
  folder: string
}

/** The main menu of the sidebar, in the order it is shown. */
export const MENU: NavigationEntry[] = [
  { href: '/inbox', label: 'Inbox', view: 'flat-files', folder: INBOX_ROOT },
  { href: '/projects', label: 'Projects', view: 'project-overview', folder: BOARD_ROOT },
  { href: '/skills', label: 'Skills', view: 'folder-tree', folder: SKILLS_ROOT },
  { href: '/research', label: 'Research', view: 'folder-tree', folder: RESEARCH_ROOT },
]

/** The file list sits in its own bar, below the divider. */
export const FILE_LIST: NavigationEntry = {
  href: '/file-list',
  label: 'File List',
  shortLabel: 'List',
  view: 'folder-tree',
  folder: '',
}

/** The file explorer sits below the file list. */
export const FILE_EXPLORER: NavigationEntry = {
  href: '/file-explorer',
  label: 'File Explorer',
  shortLabel: 'Explorer',
  view: 'file-explorer',
  folder: '',
}

/** Settings stays at the bottom of the sidebar. */
export const FOOTER: NavigationEntry = {
  href: '/settings',
  label: 'Settings',
  view: 'settings',
  folder: '',
}

/**
 * The folders of the workspace of the app. They live in the folder of the app
 * inside the repository, and are only visible in the file list and the file
 * explorer, never as an entry of the menu.
 */
export const REPOSITORY_FOLDERS = [BOARD_ROOT, RESEARCH_ROOT, INBOX_ROOT, SKILLS_ROOT]

/** Every entry of the menu, in the order it is shown. */
export const ALL_ENTRIES: NavigationEntry[] = [...MENU, FILE_LIST, FILE_EXPLORER, FOOTER]

/** The entries of the mobile tab bar: the menu plus the two file views. */
export const MOBILE_ENTRIES: NavigationEntry[] = [...MENU, FILE_LIST, FILE_EXPLORER]
