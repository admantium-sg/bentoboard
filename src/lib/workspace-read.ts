import { headFile, listTree, readBlobBytes, runGit, type GitRepo, type TreeEntry } from './git/repo'

/**
 * The read path of the workspace, shared by the list of the attachments and the
 * route that serves the bytes.
 *
 * A clone holds the history of the branch, but its `HEAD` is not always the
 * commit that holds the newest file: the app writes a file, commits it and
 * pushes it, and a clone that was replaced — or a commit of another writer that
 * the clone has not fetched — leaves `HEAD` behind. The file is then in the
 * remote ref of the branch and not in `HEAD`.
 *
 * Both routes read the same commits in the same order: the list of the
 * attachments names a file that the raw route can serve. A file that no commit
 * holds is a file that the working copy may hold — the app writes a file before
 * it commits it.
 */

/** The commits of the workspace that can hold a file, the newest first. */
export async function workspaceTreeishes(repo: GitRepo, branch: string): Promise<string[]> {
  const treeishes = ['HEAD']
  const name = branch.trim()
  const candidates = name === '' ? [] : [`refs/remotes/origin/${name}`]
  // The default branch of the remote: the branch of the connection is the branch
  // the app pushes to, the default branch is the one the clone was made from.
  candidates.push('refs/remotes/origin/HEAD')
  for (const ref of candidates) {
    if (await refExists(repo, ref)) {
      treeishes.push(ref)
      break
    }
  }
  return treeishes
}

/** Does the repository hold the ref? */
export async function refExists(repo: GitRepo, ref: string): Promise<boolean> {
  const result = await runGit(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).catch(() => '')
  return result.trim() !== ''
}

/**
 * The bytes of a file of the workspace.
 *
 * The commits are read in order: the first one that holds the file wins. The
 * working copy is the last resort — the app writes a file into it before the
 * commit that holds it exists.
 */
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

/**
 * The entries of a folder of the workspace.
 *
 * The first commit that holds the folder wins: the list of the attachments and
 * the route that serves the bytes read the same folder of the same commit.
 */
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
