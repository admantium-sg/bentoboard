'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { flattenFiles, type FlatFile, type TreeNode } from '@/lib/file-tree'

export interface FolderTreeState {
  nodes: TreeNode[]
  files: FlatFile[]
  error: string | null
  isLoading: boolean
  reload: () => void
}

type Status = 'loading' | 'ready' | 'error'

export const REFRESH_INTERVAL_MS = 30_000

export function useFolderTree(root: string): FolderTreeState {
  const [nodes, setNodes] = useState<TreeNode[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const applied = useRef(0)
  const requestId = useRef(0)

  useEffect(() => {
    let cancelled = false
    let controller: AbortController | null = null

    const load = (background: boolean) => {
      if (cancelled) return
      if (controller) return

      const current = new AbortController()
      controller = current
      requestId.current += 1
      const id = requestId.current
      if (!background) setStatus('loading')

      fetch(`/api/fs/file-list?path=${root}`, { signal: current.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`Failed to load ${root === '' ? 'the repository' : root}`)
          return response.json()
        })
        .then((payload: unknown) => {
          const tree = (payload as { tree?: unknown }).tree
          if (!Array.isArray(tree)) throw new Error('Unexpected tree payload')
          if (cancelled || current.signal.aborted) return
          if (id < applied.current) return
          applied.current = id
          setNodes(tree as TreeNode[])
          setError(null)
          setStatus('ready')
        })
        .catch((cause: unknown) => {
          if (cancelled || current.signal.aborted) return
          if (background) return
          setError(cause instanceof Error ? cause.message : 'Failed to load the folder')
          setStatus('error')
        })
        .finally(() => {
          if (controller === current) controller = null
        })
    }

    const refresh = () => {
      if (document.visibilityState === 'hidden') return
      load(true)
    }

    load(false)

    const timer = setInterval(refresh, REFRESH_INTERVAL_MS)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      cancelled = true
      controller?.abort()
      controller = null
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [root, reloadToken])

  const reload = useCallback(() => {
    setStatus('loading')
    setReloadToken((token) => token + 1)
  }, [])

  return {
    nodes,
    files: flattenFiles(nodes),
    error,
    isLoading: status === 'loading',
    reload,
  }
}
