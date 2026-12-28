const STORAGE_KEY = 'bentoboard:last-explorer-path'

function storage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

export function rememberExplorerPath(path: string): void {
  if (!path.startsWith('/')) return
  try {
    storage()?.setItem(STORAGE_KEY, path)
  } catch {
  }
}

export function lastExplorerPath(fallback: string): string {
  try {
    const stored = storage()?.getItem(STORAGE_KEY)
    if (stored !== undefined && stored !== null && stored.startsWith('/')) return stored
  } catch {
  }
  return fallback
}
