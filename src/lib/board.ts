
export const WORKSPACE_DIR = 'bentoboard'

export const BOARD_ROOT = `${WORKSPACE_DIR}/projects`

export const RESEARCH_ROOT = `${WORKSPACE_DIR}/research`

export const INBOX_ROOT = `${WORKSPACE_DIR}/inbox`

export const SKILLS_ROOT = `${WORKSPACE_DIR}/skills`

export const WORKSPACE_ROOTS = [BOARD_ROOT, RESEARCH_ROOT, INBOX_ROOT, SKILLS_ROOT] as const

export const WORKSPACE_FOLDER_NAMES = ['projects', 'research', 'inbox', 'skills'] as const

export const LEGACY_BOARD_ROOT = 'projects'

export const LEGACY_ROOTS = [LEGACY_BOARD_ROOT, ...WORKSPACE_FOLDER_NAMES.slice(1)]

export const HORIZONS_FILE = `${WORKSPACE_DIR}/horizons.md`

export const LEAVE_DB_FILE = `${WORKSPACE_DIR}/.leave-db.jsonl`

export const LEGACY_LEAVE_DB_FILE = '.leave-db.jsonl'

export const APP_OWNED_PATHS = new Set([LEAVE_DB_FILE, LEGACY_LEAVE_DB_FILE])

export function isAppOwnedPath(filePath: string): boolean {
  return APP_OWNED_PATHS.has(filePath)
}

export function categoryOfPath(filePath: string): string {
  const segments = filePath.split('/')
  if (segments[0] === WORKSPACE_DIR && segments.length > 1) return segments[1]
  return segments[0] ?? ''
}
