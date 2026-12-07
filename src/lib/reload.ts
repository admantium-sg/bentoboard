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
