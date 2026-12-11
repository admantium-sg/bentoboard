/**
 * A full page load of the start page.
 *
 * The router keeps the state of the client alive, so a router push would keep
 * the stale connection state. A full load rebuilds it.
 */
export function reloadToStartPage(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full page load is the point
  window.location.assign('/')
}

/**
 * A full page load of the workspace.
 *
 * The connection lands here, not on the start page: the start page is the sign-in
 * screen for a signed-out user, and a signed-in user that sees the
 * "Sign in with GitHub" button there reads it as a lost session.
 */
export function reloadToWorkspace(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full page load is the point
  window.location.assign('/inbox')
}
