/**
 * The scope of the document browser.
 *
 * The documents of the app live in the four folders of the workspace. The rest
 * of the repository belongs to the user: the browser neither lists those files
 * nor opens them, and the editor never writes them. The list of the documents
 * therefore grows with the size of the workspace, not with the size of the
 * repository.
 */

import { WORKSPACE_ROOTS } from './board'

/** The folders of the repository that hold the documents of the app. */
export const DOCUMENT_ROOTS: readonly string[] = WORKSPACE_ROOTS

/**
 * Is the path a document of the app?
 *
 * The path is the path in the repository, with `/` as the separator. A path
 * that climbs out of its folder is never a document.
 */
export function isDocumentPath(filePath: string): boolean {
  if (filePath.length === 0) return false
  if (filePath.startsWith('/')) return false
  const segments = filePath.split('/')
  if (segments.some((segment) => segment === '..' || segment.length === 0)) return false
  return DOCUMENT_ROOTS.some(
    (root) => filePath === root || filePath.startsWith(`${root}/`)
  )
}
