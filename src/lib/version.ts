
export interface AppVersion {
  version: string
  commit: string
  label: string
}

export const APP_NAME = 'bentoboard'

export const UNKNOWN_VERSION = '0.0.0'

export const UNKNOWN_COMMIT = 'dev'

export function formatLabel(version: string, commit: string): string {
  return `v${version} • ${commit}`
}

export function readVersion(
  version: string | undefined = process.env.NEXT_PUBLIC_APP_VERSION,
  commit: string | undefined = process.env.NEXT_PUBLIC_COMMIT_HASH,
): AppVersion {
  const cleanVersion = version !== undefined && version.trim() !== '' ? version.trim() : UNKNOWN_VERSION
  const cleanCommit = commit !== undefined && commit.trim() !== '' ? commit.trim() : UNKNOWN_COMMIT
  return {
    version: cleanVersion,
    commit: cleanCommit,
    label: formatLabel(cleanVersion, cleanCommit),
  }
}
