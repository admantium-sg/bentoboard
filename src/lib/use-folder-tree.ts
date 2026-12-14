'use client'

import { useCallback, useEffect, useState } from 'react'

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

/**
 * Loads a folder of the repository from the tree endpoint.
 * Used by the inbox, the skills, the research and the file explorer.
 */
export function useFolderTree(root: string): FolderTreeState {
  const [nodes, setNodes] = useState<TreeNode[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    const load = () => {
      fetch(`/api/fs/file-list?path=${root}`, { signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`Failed to load ${root === '' ? 'the repository' : root}`)
          return response.json()
        })
        .then((payload: unknown) => {
          const tree = (payload as { tree?: unknown }).tree
          if (!Array.isArray(tree)) throw new Error('Unexpected tree payload')
          setNodes(tree as TreeNode[])
          setError(null)
          setStatus('ready')
        })
        .catch((cause: unknown) => {
          if (controller.signal.aborted) return
          setError(cause instanceof Error ? cause.message : 'Failed to load the folder')
          setStatus('error')
        })
    }

    load()
    return () => controller.abort()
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
