import { commitPaths, type GitRepo } from './repo'

let queue: Promise<unknown> = Promise.resolve()

export function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}

export function enqueueCommit(repo: GitRepo, paths: string[], message: string): Promise<string | null> {
  return runSerialized(() => commitPaths(repo, paths, message))
}
