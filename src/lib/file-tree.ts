/**
 * Helpers for the file tree of the connected repository.
 *
 * The tree is built from flat, root-relative paths. No folder name is
 * special: every folder of the repository is just a folder.
 */

export interface TreeNode {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  /** The last change of a file, as an ISO date. Only files carry it. */
  modifiedAt?: string
  /** The file is done: its frontmatter says `status: done`. Only files carry it. */
  done?: boolean
  children?: TreeNode[]
}

export interface TreeEntryInput {
  path: string
  type: 'file' | 'directory'
  size?: number
  modifiedAt?: string
  done?: boolean
}

/** Names that never show up in the explorer. */
export function isHiddenName(name: string): boolean {
  return name === 'node_modules' || name === '.git' || name.startsWith('.')
}

interface MutableDir {
  name: string
  path: string
  dirs: Map<string, MutableDir>
  files: TreeNode[]
}

function toNodes(dir: MutableDir): TreeNode[] {
  const directories: TreeNode[] = []
  for (const child of dir.dirs.values()) {
    directories.push({
      name: child.name,
      path: child.path,
      type: 'directory',
      children: toNodes(child),
    })
  }
  directories.sort((a, b) => a.name.localeCompare(b.name))

  const files = [...dir.files].sort((a, b) => a.name.localeCompare(b.name))
  return [...directories, ...files]
}

/**
 * The time of a timestamp in milliseconds.
 *
 * The dates of the commits carry the offset of the machine that made them,
 * so they are compared as points in time and not as text. A date that
 * cannot be read has no time and the file comes last.
 */
function timestampValue(timestamp: string | undefined): number | null {
  if (timestamp === undefined || timestamp === '') return null
  const time = Date.parse(timestamp)
  return Number.isNaN(time) ? null : time
}

/**
 * Sort the files of every folder by their last change, newest first.
 * Folders keep their position; files without a timestamp come last.
 */
export function sortTreeByTimestamp(nodes: TreeNode[]): TreeNode[] {
  const sorted = nodes.map((node) => node.children === undefined
    ? node
    : { ...node, children: sortTreeByTimestamp(node.children) })

  const folders = sorted.filter((child) => child.type === 'directory')
  const files = sorted
      .filter((child) => child.type === 'file')
      .sort((a, b) => {
        const aTime = timestampValue(a.modifiedAt)
        const bTime = timestampValue(b.modifiedAt)
        if (aTime === null || bTime === null) {
          return aTime === bTime ? a.name.localeCompare(b.name) : aTime === null ? 1 : -1
        }
        return bTime - aTime || a.name.localeCompare(b.name)
      })

  return [...folders, ...files]
}

/**
 * Build a nested tree from flat paths.
 * Folders come first, then files, each group sorted by name. A folder that
 * holds no file of its own is kept, so folders that only carry a `.gitkeep`
 * still show up.
 */
export function buildTree(entries: TreeEntryInput[]): TreeNode[] {
  const root: MutableDir = { name: '', path: '', dirs: new Map(), files: [] }

  /** Create the folder chain of a path and return its deepest folder. */
  const ensureDir = (dirPath: string): MutableDir | null => {
    if (dirPath === '') return root

    let dir = root
    let prefix = ''
    for (const part of dirPath.split('/')) {
      if (part === '' || isHiddenName(part)) return null
      prefix = prefix === '' ? part : `${prefix}/${part}`
      let child = dir.dirs.get(part)
      if (child === undefined) {
        child = { name: part, path: prefix, dirs: new Map(), files: [] }
        dir.dirs.set(part, child)
      }
      dir = child
    }
    return dir
  }

  for (const entry of entries) {
    if (entry.type === 'directory') {
      ensureDir(entry.path)
      continue
    }

    const parts = entry.path.split('/')
    const name = parts.pop()
    if (name === undefined || name === '' || isHiddenName(name)) continue

    const dir = ensureDir(parts.join('/'))
    if (dir === null) continue

    dir.files.push({
      name,
      path: entry.path,
      type: 'file',
      ...(entry.size === undefined ? {} : { size: entry.size }),
      ...(entry.modifiedAt === undefined ? {} : { modifiedAt: entry.modifiedAt }),
      ...(entry.done === undefined ? {} : { done: entry.done }),
    })
  }

  return toNodes(root)
}

/**
 * Keep the nodes whose name matches, together with the folders that lead to
 * a match. A folder that matches itself keeps all of its children.
 */
export function filterTree(nodes: TreeNode[], term: string): TreeNode[] {
  const needle = term.trim().toLowerCase()
  if (needle === '') return nodes

  const keep = (node: TreeNode): TreeNode | null => {
    if (node.name.toLowerCase().includes(needle)) return node
    if (node.children === undefined) return null

    const children = node.children
      .map(keep)
      .filter((child): child is TreeNode => child !== null)
    if (children.length === 0) return null

    return { ...node, children }
  }

  return nodes.map(keep).filter((node): node is TreeNode => node !== null)
}

export interface FlatFile {
  name: string
  path: string
  size?: number
  /** The last change of the file, as an ISO date. */
  modifiedAt?: string
  /** The file is done: its frontmatter says `status: done`. */
  done?: boolean
}

/**
 * Flatten a tree into a plain list of files, sorted by path. Used by the
 * inbox, which shows files without any folder hierarchy.
 */
export function flattenFiles(nodes: TreeNode[]): FlatFile[] {
  const files: FlatFile[] = []

  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      if (node.type === 'file') {
        files.push({
          name: node.name,
          path: node.path,
          ...(node.size === undefined ? {} : { size: node.size }),
          ...(node.modifiedAt === undefined ? {} : { modifiedAt: node.modifiedAt }),
          ...(node.done === undefined ? {} : { done: node.done }),
        })
        continue
      }
      walk(node.children ?? [])
    }
  }

  walk(nodes)
  files.sort((a, b) => a.path.localeCompare(b.path))
  return files
}

/**
 * Sort a flat list of files by their last change, newest first.
 * Files without a timestamp come last.
 */
export function sortFilesByTimestamp(files: FlatFile[]): FlatFile[] {
  return [...files].sort((a, b) => {
    const aTime = timestampValue(a.modifiedAt)
    const bTime = timestampValue(b.modifiedAt)
    if (aTime === null || bTime === null) {
      return aTime === bTime ? a.name.localeCompare(b.name) : aTime === null ? 1 : -1
    }
    return bTime - aTime || a.name.localeCompare(b.name)
  })
}

/** Count the files and folders of a tree. */
export function countTree(nodes: TreeNode[]): { files: number; folders: number } {
  let files = 0
  let folders = 0
  for (const node of nodes) {
    if (node.type === 'file') {
      files += 1
      continue
    }
    folders += 1
    const counts = countTree(node.children ?? [])
    files += counts.files
    folders += counts.folders
  }
  return { files, folders }
}
