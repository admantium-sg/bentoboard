'use client'

import { useEffect } from 'react'

import { rememberExplorerPath } from '@/lib/explorer-path'

export function useExplorerPath(path: string): void {
  useEffect(() => {
    rememberExplorerPath(path)
  }, [path])
}
