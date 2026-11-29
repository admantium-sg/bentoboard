import { commitPaths, type GitRepo } from './repo'

/**
 * One queue per workspace. Writes to different repositories never wait for each other,
 * while writes to the same repository stay in order so git never sees two commits at once.
 */
const queues = new Map<string, Promise<unknown>>()

export function runSerialized<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve()
  const result = previous.then(task, task)
  queues.set(key, result.catch(() => {}))
  return result
}

export function enqueueCommit(repo: GitRepo, paths: string[], message: string): Promise<string | null> {
  return runSerialized(repo.dir, () => commitPaths(repo, paths, message))
}
