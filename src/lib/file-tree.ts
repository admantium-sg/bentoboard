
export interface TreeNode {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  modifiedAt?: string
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

function timestampValue(timestamp: string | undefined): number | null {
  if (timestamp === undefined || timestamp === '') return null
  const time = Date.parse(timestamp)
  return Number.isNaN(time) ? null : time
}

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

export function buildTree(entries: TreeEntryInput[]): TreeNode[] {
  const root: MutableDir = { name: '', path: '', dirs: new Map(), files: [] }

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
  modifiedAt?: string
  done?: boolean
}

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
