import { commitPaths, type GitRepo } from './repo'

let queue: Promise<unknown> = Promise.resolve()

export function enqueueCommit(repo: GitRepo, paths: string[], message: string): Promise<string | null> {
  const result = queue.then(() => commitPaths(repo, paths, message))
  queue = result.catch(() => {})
  return result
}
