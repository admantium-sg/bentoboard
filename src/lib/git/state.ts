import path from 'node:path'

import { isSafeSegment, UnsafePathError } from '../path-guard'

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
 * The directory of a login.
 *
 * It holds the checkout of the login, the credentials of the login and the askpass
 * script of the login. The login is checked before it becomes a path segment: a
 * login with a path segment in it never reaches the disk.
 */
export function loginDirFor(stateDir: string, login: string): string {
  if (!isSafeSegment(login)) throw new UnsafePathError('escape')
  return path.join(stateDir, 'users', login)
}

/**
 * The checkout of a login. The path comes from the login and the state directory, never
 * from a file that can be edited.
 */
export function repoPathFor(stateDir: string, login: string): string {
  return path.join(loginDirFor(stateDir, login), 'repo')
}
