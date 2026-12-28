const COOKIE_NAME = 'bentoboard:inbox-sort'

export type InboxSort = 'name' | 'date'

const MAX_AGE_SECONDS = 60 * 60 * 24 * 365

function readCookie(): string | null {
  if (typeof document === 'undefined') return null
  for (const part of document.cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === COOKIE_NAME) return decodeURIComponent(rest.join('='))
  }
  return null
}

export function readInboxSort(): InboxSort {
  return readCookie() === 'date' ? 'date' : 'name'
}

export function writeInboxSort(sort: InboxSort): void {
  if (typeof document === 'undefined') return
  try {
    document.cookie = `${COOKIE_NAME}=${sort}; path=/; max-age=${MAX_AGE_SECONDS}; samesite=lax`
  } catch {
  }
}
