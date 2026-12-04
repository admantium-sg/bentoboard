import path from 'node:path'

/**
 * The state of the repository layout.
 *
 * The clone of a connected repository lives at `<stateDir>/users/<login>/repo`.
 * The two helpers below find the state directory and the login of a clone.
 */
export function stateDirForRepo(repoPath: string): string {
  return path.resolve(repoPath, '..', '..', '..')
}

export function loginForRepo(repoPath: string): string {
  return path.basename(path.dirname(repoPath))
}

/**
 * The checkout of a login. The path comes from the login and the state directory, never
 * from a file that can be edited.
 */
export function repoPathFor(stateDir: string, login: string): string {
  return path.join(stateDir, 'users', login, 'repo')
}
