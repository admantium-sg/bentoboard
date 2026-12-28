
import { WORKSPACE_ROOTS } from './board'

export const DOCUMENT_ROOTS: readonly string[] = WORKSPACE_ROOTS

export function isDocumentPath(filePath: string): boolean {
  if (filePath.length === 0) return false
  if (filePath.startsWith('/')) return false
  const segments = filePath.split('/')
  if (segments.some((segment) => segment === '..' || segment.length === 0)) return false
  return DOCUMENT_ROOTS.some(
    (root) => filePath === root || filePath.startsWith(`${root}/`)
  )
}
