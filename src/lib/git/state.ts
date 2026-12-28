import path from 'node:path'

import { isSafeSegment, UnsafePathError } from '../path-guard'

export function stateDirForRepo(repoPath: string): string {
  return path.resolve(repoPath, '..', '..', '..')
}

export function loginForRepo(repoPath: string): string {
  return path.basename(path.dirname(repoPath))
}

export function loginDirFor(stateDir: string, login: string): string {
  if (!isSafeSegment(login)) throw new UnsafePathError('escape')
  return path.join(stateDir, 'users', login)
}

export function repoPathFor(stateDir: string, login: string): string {
  return path.join(loginDirFor(stateDir, login), 'repo')
}
