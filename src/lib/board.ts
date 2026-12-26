/**
 * The layout of the workspace of the app.
 *
 * The data of BentoBoard lives in one folder of the connected repository:
 * `bentoboard/`. The root of the repository belongs to the user — their own
 * files, their own folders, their own history. The app writes only into its
 * own folder, so connecting a repository that already holds content never
 * touches the content of the user.
 *
 * Every path of the app is built from these constants. A git path and a path
 * on the disk are the same string here: the separator is `/` in both.
 */

/** The folder of the connected repository that holds the data of the app. */
export const WORKSPACE_DIR = 'bentoboard'

/** The folder of the connected repository that holds the boards. */
export const BOARD_ROOT = `${WORKSPACE_DIR}/projects`

/** The folder that holds the research output. */
export const RESEARCH_ROOT = `${WORKSPACE_DIR}/research`

/** The folder that holds the quick capture. */
export const INBOX_ROOT = `${WORKSPACE_DIR}/inbox`

/** The folder that holds the skill sources. */
export const SKILLS_ROOT = `${WORKSPACE_DIR}/skills`

/** The four folders of the workspace, in the order they are created. */
export const WORKSPACE_ROOTS = [BOARD_ROOT, RESEARCH_ROOT, INBOX_ROOT, SKILLS_ROOT] as const

/** The names of the folders of the workspace, without the folder of the app. */
export const WORKSPACE_FOLDER_NAMES = ['projects', 'research', 'inbox', 'skills'] as const

/**
 * The folders of a workspace that was created before the app had a folder of
 * its own. They sit in the root of the repository and are moved into
 * `bentoboard/` when the repository is connected again.
 */
export const LEGACY_BOARD_ROOT = 'projects'

export const LEGACY_ROOTS = [LEGACY_BOARD_ROOT, ...WORKSPACE_FOLDER_NAMES.slice(1)]

/** The file that holds the horizons of the workspace and their order. */
export const HORIZONS_FILE = `${WORKSPACE_DIR}/horizons.md`

/** The file that holds the state of the leave tracker. */
export const LEAVE_DB_FILE = `${WORKSPACE_DIR}/.leave-db.jsonl`

/** The file of the leave tracker in a workspace of the old layout. */
export const LEGACY_LEAVE_DB_FILE = '.leave-db.jsonl'

/** The paths of the app that belong to the app and never to the user's repository. */
export const APP_OWNED_PATHS = new Set([LEAVE_DB_FILE, LEGACY_LEAVE_DB_FILE])

/** Whether a path is a file of the app that must stay out of the user's repository. */
export function isAppOwnedPath(filePath: string): boolean {
  return APP_OWNED_PATHS.has(filePath)
}

/**
 * The category of a document: the folder it lives in.
 *
 * A document of the app lives in `bentoboard/<category>/…` — its category is
 * the name of the folder under the folder of the app. A document of the user
 * lives in the root of the repository: its category is the first folder of its
 * path. The category of the documents of the app does not change with the
 * layout: a note of the research is a `research` before and after.
 */
export function categoryOfPath(filePath: string): string {
  const segments = filePath.split('/')
  if (segments[0] === WORKSPACE_DIR && segments.length > 1) return segments[1]
  return segments[0] ?? ''
}
