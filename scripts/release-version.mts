/**
 * The version of a release, derived from the commits.
 *
 * The rules are the ones of BENTO-083: SemVer 2.0.0 with Conventional Commits as the driver.
 * The script is the single place that knows them — the release workflow calls it, the tests
 * hold it.
 *
 * The rules:
 * - Every conventional commit produces a release.
 * - `feat:` and `chore:` bump MINOR.
 * - Every other type (`fix:`, `docs:`, `perf:`, `refactor:`, `test:`, `build:`, `ci:`,
 *   `style:`, `revert:`, …) bumps PATCH.
 * - A `!` after the type or a `BREAKING CHANGE:` footer bumps MAJOR.
 * - Before `1.0.0` a breaking change bumps MINOR (SemVer §4).
 * - A commit without a type (a merge commit, for example) asks for no release, and so does
 *   the release commit of the workflow itself (`chore(release): the version X.Y.Z`).
 */

import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** How far the version moves. */
export type Bump = 'major' | 'minor' | 'patch' | null

/** One commit of the history. */
export interface Commit {
  subject: string
  body: string
}

/** The plan of a release. */
export interface ReleasePlan {
  /** The version of the last release, the base of the bump. */
  base: string
  /** The tag of the last release, empty when there is none. */
  tag: string
  /** The bump the commits ask for. */
  bump: Bump
  /** The new version, empty when there is no release. */
  version: string
  /** False when the commits ask for no release at all. */
  release: boolean
  /** The commits the plan is based on. */
  commits: number
}

const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m

/**
 * The bump the commits ask for — the strongest one wins.
 */
export function computeBump(commits: Commit[]): Bump {
  let bump: Bump = null
  for (const commit of commits) {
    const candidate = bumpOf(commit)
    if (candidate === 'major') return 'major'
    if (candidate === 'minor') bump = 'minor'
    else if (candidate === 'patch' && bump === null) bump = 'patch'
  }
  return bump
}

/**
 * The bump of a single commit.
 */
export function bumpOf(commit: Commit): Bump {
  const subject = commit.subject.trim()
  const match = /^([a-z]+)(\([^)]*\))?(!)?:/.exec(subject)
  if (!match) return null
  const type = match[1]
  const scope = match[2]?.slice(1, -1) ?? ''
  // The release commit of the workflow never asks for a release — it would release forever.
  if (type === 'chore' && scope === 'release') return null
  const breaking = match[3] === '!' || BREAKING_FOOTER.test(commit.body ?? '')
  if (breaking) return 'major'
  if (type === 'feat' || type === 'chore') return 'minor'
  return 'patch'
}

/**
 * The version after the bump. Before `1.0.0` a breaking change bumps MINOR, not MAJOR.
 */
export function nextVersion(base: string, bump: Bump): string {
  const parts = base.split('.').map((part) => Number.parseInt(part, 10))
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) {
    throw new Error(`The base version "${base}" is not a semantic version`)
  }
  let [major, minor, patch] = parts
  if (bump === 'major' && major === 0) {
    minor += 1
    patch = 0
  } else if (bump === 'major') {
    major += 1
    minor = 0
    patch = 0
  } else if (bump === 'minor') {
    minor += 1
    patch = 0
  } else if (bump === 'patch') {
    patch += 1
  }
  return `${major}.${minor}.${patch}`
}

const EMPTY_SECTION = `## [Unreleased]

### Added

- Nothing yet.

### Changed

- Nothing yet.

### Fixed

- Nothing yet.

### Removed

- Nothing yet.

`

/**
 * The changelog with the notes of the `[Unreleased]` section under the new version.
 */
export function rewriteChangelog(text: string, version: string, date: string): string {
  const heading = `## [${version}] - ${date}`
  if (text.includes('## [Unreleased]')) {
    return text.replace('## [Unreleased]', `${EMPTY_SECTION}${heading}`)
  }
  const lines = text.split('\n')
  const index = lines.findIndex((line) => line.startsWith('## '))
  if (index === -1) {
    return `${text.trimEnd()}\n\n${heading}\n`
  }
  lines.splice(index, 0, `${heading}`, '')
  return lines.join('\n')
}

/**
 * The commits of the history, read from git.
 */
export function readCommits(from: string | null): Commit[] {
  const range = from ? `${from}..HEAD` : 'HEAD'
  const raw = git(['log', '--format=%H%x1f%s%x1f%b%x1e', range])
  return parseCommits(raw)
}

/**
 * The commits of a git log, in the format of `--format=%H%x1f%s%x1f%b%x1e`.
 */
export function parseCommits(raw: string): Commit[] {
  return raw
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
    .map((entry) => {
      const [, subject = '', body = ''] = entry.split('\x1f')
      return { subject, body }
    })
}

/**
 * The tag of the last release, empty when there is none.
 */
export function readLastTag(): string {
  const tags = git(['tag', '-l', 'v[0-9]*', '--sort=-v:refname'])
  const [tag] = tags.split('\n').filter((line) => line.trim() !== '')
  return tag ? tag.trim() : ''
}

/**
 * The plan of the release of the current state of the repository.
 */
export function planRelease(): ReleasePlan {
  const tag = readLastTag()
  const packageVersion = readPackageVersion()
  const base = tag ? tag.replace(/^v/, '') : packageVersion
  const commits = readCommits(tag || null)
  const bump = computeBump(commits)
  const version = bump ? nextVersion(base, bump) : ''
  return { base, tag, bump, version, release: bump !== null, commits: commits.length }
}

/**
 * The version of package.json.
 */
export function readPackageVersion(): string {
  const raw = readFileSync('package.json', 'utf8')
  const parsed = JSON.parse(raw) as { version?: unknown }
  if (typeof parsed.version !== 'string') throw new Error('package.json has no version')
  return parsed.version
}

/**
 * Move the notes of the `[Unreleased]` section under the new version.
 */
export function applyChangelog(version: string, date: string): void {
  const file = 'CHANGELOG.md'
  writeFileSync(file, rewriteChangelog(readFileSync(file, 'utf8'), version, date))
}

function git(args: string[]): string {
  return execSync(`git ${args.map((arg) => `'${arg.replace(/'/g, "'\\''")}'`).join(' ')}`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
}

function main(argv: string[]): void {
  const command = argv[0]
  if (command === '--plan') {
    process.stdout.write(`${JSON.stringify(planRelease(), null, 2)}\n`)
    return
  }
  if (command === '--changelog') {
    const version = argv[1]
    const date = argv[2] ?? new Date().toISOString().slice(0, 10)
    if (!version) throw new Error('--changelog needs the version')
    applyChangelog(version, date)
    return
  }
  process.stderr.write('Usage: release-version.ts --plan | --changelog <version> [date]\n')
  process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2))
}
