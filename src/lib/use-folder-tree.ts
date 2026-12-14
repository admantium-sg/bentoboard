'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { flattenFiles, type FlatFile, type TreeNode } from '@/lib/file-tree'

export interface FolderTreeState {
  /** The tree as it comes from the repository. */
  nodes: TreeNode[]
  /** The same tree flattened into a plain list of files. */
  files: FlatFile[]
  error: string | null
  isLoading: boolean
  /** Load the folder again. */
  reload: () => void
}

type Status = 'loading' | 'ready' | 'error'

/** How often the folder is loaded again while the page is visible. */
export const REFRESH_INTERVAL_MS = 30_000

/**
 * Loads a folder of the repository from the tree endpoint.
 * Used by the inbox, the skills, the research and the file list.
 *
 * The folder is loaded again when the window regains focus and every
 * `REFRESH_INTERVAL_MS` while the page is visible. A tab in the background
 * does not poll.
 *
 * Only one request runs at a time: a refresh that comes while a request is
 * running waits for it. A response that is older than the one on the screen
 * is dropped, so a slow request cannot overwrite a newer list.
 *
 * The list is replaced in place. The folders the user opened and the scroll
 * position stay, because the rows keep their path as their key.
 */
export function useFolderTree(root: string): FolderTreeState {
  const [nodes, setNodes] = useState<TreeNode[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  // the id of the response that is on the screen
  const applied = useRef(0)
  // the id of the request that is running
  const requestId = useRef(0)

  useEffect(() => {
    let cancelled = false
    let controller: AbortController | null = null

    const load = (background: boolean) => {
      if (cancelled) return
      // a running request is never joined by a second one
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
          // a response that is older than the one on the screen is dropped
          if (id < applied.current) return
          applied.current = id
          setNodes(tree as TreeNode[])
          setError(null)
          setStatus('ready')
        })
        .catch((cause: unknown) => {
          if (cancelled || current.signal.aborted) return
          // a failed refresh keeps the list that is on the screen
          if (background) return
          setError(cause instanceof Error ? cause.message : 'Failed to load the folder')
          setStatus('error')
        })
        .finally(() => {
          if (controller === current) controller = null
        })
    }

    const refresh = () => {
      // a tab in the background does not poll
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
