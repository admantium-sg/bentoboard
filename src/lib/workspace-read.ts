import { headFile, listTree, readBlobBytes, runGit, type GitRepo, type TreeEntry } from './git/repo'


export async function workspaceTreeishes(repo: GitRepo, branch: string): Promise<string[]> {
  const treeishes = ['HEAD']
  const name = branch.trim()
  const candidates = name === '' ? [] : [`refs/remotes/origin/${name}`]
  candidates.push('refs/remotes/origin/HEAD')
  for (const ref of candidates) {
    if (await refExists(repo, ref)) {
      treeishes.push(ref)
      break
    }
  }
  return treeishes
}

export async function refExists(repo: GitRepo, ref: string): Promise<boolean> {
  const result = await runGit(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).catch(() => '')
  return result.trim() !== ''
}

export async function readWorkspaceFile(
  repo: GitRepo,
  treeishes: string[],
  gitPath: string
): Promise<{ oid: string; size: number; data: Buffer; source: string } | null> {
  for (const treeish of treeishes) {
    const head = await headFile(repo, gitPath, treeish)
    if (head === null) continue
    return {
      oid: head.oid,
      size: head.size,
      data: await readBlobBytes(repo, head.oid),
      source: treeish,
    }
  }
  return null
}

export async function listWorkspaceTree(
  repo: GitRepo,
  treeishes: string[],
  folder: string
): Promise<{ treeish: string; tree: TreeEntry } | null> {
  for (const treeish of treeishes) {
    const trees = await listTree(repo, treeish, folder).catch(() => [])
    const tree = trees.find((entry) => entry.type === 'tree')
    if (tree !== undefined) return { treeish, tree }
  }
  return null
}
