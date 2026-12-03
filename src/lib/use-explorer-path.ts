'use client'

import { useEffect } from 'react'

import { rememberExplorerPath } from '@/lib/explorer-path'

/**
 * Remember the route of the browser the user is in.
 *
 * The file view returns to that route after a delete, so the user is back at the place the
 * file was opened from.
 */
export function useExplorerPath(path: string): void {
  useEffect(() => {
    rememberExplorerPath(path)
  }, [path])
}
