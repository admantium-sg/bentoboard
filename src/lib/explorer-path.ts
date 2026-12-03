/**
 * The route of the file browser the user came from.
 *
 * The file view returns there after a delete: the user opened a file in the file explorer,
 * the skills tree, the research tree, the folder browser or the inbox and expects to be back
 * at that place, not in the workspace view.
 *
 * The route lives in the session storage: it lasts as long as the tab and is gone with it.
 * A route in the local storage would send the user to a view of a former session.
 */
const STORAGE_KEY = 'bentoboard:last-explorer-path'

function storage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/** Remember the route of the browser the user is in. */
export function rememberExplorerPath(path: string): void {
  if (!path.startsWith('/')) return
  try {
    storage()?.setItem(STORAGE_KEY, path)
  } catch {
    // A browser without a session storage keeps no route, the fallback is used.
  }
}

/**
 * The route of the last browser the user was in.
 *
 * @param fallback the route to use when no browser was seen yet
 */
export function lastExplorerPath(fallback: string): string {
  try {
    const stored = storage()?.getItem(STORAGE_KEY)
    if (stored !== undefined && stored !== null && stored.startsWith('/')) return stored
  } catch {
    // A browser without a session storage keeps no route, the fallback is used.
  }
  return fallback
}
