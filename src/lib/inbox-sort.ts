/**
 * The order of the items of the inbox.
 *
 * The inbox is a capture list: the item the user wrote last is the one they
 * want to see first. The order lives in a cookie, so it survives the reload
 * of the list (the page loads the inbox again every 30 s) and the reload of
 * the page itself.
 */
const COOKIE_NAME = 'bentoboard:inbox-sort'

/** The order of the items: by name (the default) or by the last change. */
export type InboxSort = 'name' | 'date'

/** The cookie keeps the order for a year. */
const MAX_AGE_SECONDS = 60 * 60 * 24 * 365

function readCookie(): string | null {
  if (typeof document === 'undefined') return null
  for (const part of document.cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === COOKIE_NAME) return decodeURIComponent(rest.join('='))
  }
  return null
}

/** The order the user has chosen; the name order, if nothing was chosen yet. */
export function readInboxSort(): InboxSort {
  return readCookie() === 'date' ? 'date' : 'name'
}

/** Remember the order the user has chosen. */
export function writeInboxSort(sort: InboxSort): void {
  if (typeof document === 'undefined') return
  try {
    document.cookie = `${COOKIE_NAME}=${sort}; path=/; max-age=${MAX_AGE_SECONDS}; samesite=lax`
  } catch {
    // A browser without cookies keeps the order of this page only.
  }
}
