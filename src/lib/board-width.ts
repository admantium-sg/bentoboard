/**
 * The width of the content of a page.
 *
 * The board of a project needs the whole window: the eight lanes of the
 * board are the main view of the app, and a lane that cannot be seen is a
 * lane that does not exist for the user. Every other page keeps the narrow,
 * centred width of the app.
 *
 * The rule lives in one module, so the layout and the test read the same
 * decision.
 */

/** The route of the board of a project: `/projects/<slug>`. */
const BOARD_PATH = /^\/projects\/[^/]+\/?$/

/**
 * The path of the board of a project?
 *
 * The ticket page of a project (`/projects/<slug>/ticket/<id>`) is an
 * ordinary page and keeps the narrow width.
 */
export function isBoardPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return BOARD_PATH.test(pathname)
}
