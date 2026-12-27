/**
 * The version of the app, read from the build.
 *
 * `next.config.ts` puts the version of `package.json` and the short hash of the build
 * commit into the environment as build metadata. Nothing is read at runtime, so the
 * request path stays free of a git call.
 */

export interface AppVersion {
  /** The version of `package.json`, without the `v`. */
  version: string
  /** The short hash of the build commit, or `dev` when it is unknown. */
  commit: string
  /** The label of the build: `v{version} • {commit}`. */
  label: string
}

/** The name of the service: the name of the package. */
export const APP_NAME = 'bentoboard'

/** The version of a build without a `package.json` version. */
export const UNKNOWN_VERSION = '0.0.0'

/** The commit of a build without a git repository. */
export const UNKNOWN_COMMIT = 'dev'

/** The label of the build: `v{version} • {commit}`. */
export function formatLabel(version: string, commit: string): string {
  return `v${version} • ${commit}`
}

/**
 * The version of the running build.
 *
 * The values come from the environment, so they are inlined at build time. A build
 * without a git repository falls back to `dev`, a build without a version to `0.0.0`.
 */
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
