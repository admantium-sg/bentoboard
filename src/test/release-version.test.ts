import { describe, expect, it } from 'vitest'

import { bumpOf, computeBump, nextVersion, parseCommits, rewriteChangelog } from '../../scripts/release-version.mts'

describe('the commits of the history', () => {
  it('reads the subject and the body of a git log', () => {
    const raw = 'abc123\x1ffeat(board): the ticket list\x1f\x1e' + 'def456\x1ffix(board): the empty state\x1fBREAKING CHANGE: it changed\x1e'
    expect(parseCommits(raw)).toEqual([
      { subject: 'feat(board): the ticket list', body: '' },
      { subject: 'fix(board): the empty state', body: 'BREAKING CHANGE: it changed' },
    ])
  })
})

describe('the bump of a commit', () => {
  it('bumps minor for a feature', () => {
    expect(bumpOf({ subject: 'feat(board): the ticket list', body: '' })).toBe('minor')
  })

  it('bumps patch for a fix', () => {
    expect(bumpOf({ subject: 'fix(board): the empty state', body: '' })).toBe('patch')
  })

  it('bumps major for a breaking change', () => {
    expect(bumpOf({ subject: 'feat(board)!: the new format', body: '' })).toBe('major')
    expect(bumpOf({ subject: 'fix(board): the format', body: 'BREAKING CHANGE: the format changed' })).toBe('major')
  })

  it('bumps minor for a chore', () => {
    expect(bumpOf({ subject: 'chore(deps): update the dependencies', body: '' })).toBe('minor')
  })

  it('bumps patch for the other types', () => {
    for (const type of ['docs', 'fix', 'refactor', 'test', 'style', 'perf', 'build', 'ci', 'revert']) {
      expect(bumpOf({ subject: `${type}: something`, body: '' })).toBe('patch')
    }
  })

  it('has no bump for a commit without a type', () => {
    expect(bumpOf({ subject: 'a commit without a type', body: '' })).toBeNull()
    expect(bumpOf({ subject: 'Merge pull request #83 from admantium-sg/docs/readme', body: '' })).toBeNull()
  })

  it('has no bump for the release commit of the workflow', () => {
    expect(bumpOf({ subject: 'chore(release): the version 0.7.0', body: '' })).toBeNull()
  })
})

describe('the bump of the commits', () => {
  it('takes the strongest bump', () => {
    expect(computeBump([
      { subject: 'fix: a fix', body: '' },
      { subject: 'feat: a feature', body: '' },
    ])).toBe('minor')
  })

  it('takes major over everything', () => {
    expect(computeBump([
      { subject: 'feat: a feature', body: '' },
      { subject: 'fix!: a breaking fix', body: '' },
    ])).toBe('major')
  })

  it('has no bump without a typed commit', () => {
    expect(computeBump([
      { subject: 'a commit without a type', body: '' },
      { subject: 'chore(release): the version 0.7.0', body: '' },
    ])).toBeNull()
    expect(computeBump([])).toBeNull()
  })

  it('bumps minor for a chore and patch for a docs change', () => {
    expect(computeBump([
      { subject: 'docs: the readme', body: '' },
      { subject: 'chore: the dependencies', body: '' },
    ])).toBe('minor')
    expect(computeBump([{ subject: 'docs: the readme', body: '' }])).toBe('patch')
  })
})

describe('the version after the bump', () => {
  it('bumps the patch', () => {
    expect(nextVersion('0.2.0', 'patch')).toBe('0.2.1')
  })

  it('bumps the minor', () => {
    expect(nextVersion('0.2.0', 'minor')).toBe('0.3.0')
    expect(nextVersion('1.2.3', 'minor')).toBe('1.3.0')
  })

  it('bumps the major from 1.0.0 on', () => {
    expect(nextVersion('1.2.3', 'major')).toBe('2.0.0')
  })

  it('bumps the minor before 1.0.0 — a breaking change does not force 1.0.0', () => {
    expect(nextVersion('0.2.0', 'major')).toBe('0.3.0')
  })

  it('refuses a version that is not semantic', () => {
    expect(() => nextVersion('0.2', 'patch')).toThrow()
  })
})

describe('the changelog of a release', () => {
  const changelog = `# Changelog

The format follows Keep a Changelog.

## [Unreleased]

### Added

- The board: drag and drop tickets.

## [0.1.0] - 2026-12-08

### Added

- The first release.
`

  it('moves the notes under the new version', () => {
    const result = rewriteChangelog(changelog, '0.2.1', '2026-12-09')
    expect(result).toContain('## [0.2.1] - 2026-12-09')
    expect(result).toContain('- The board: drag and drop tickets.')
    expect(result).toContain('## [0.1.0] - 2026-12-08')
  })

  it('keeps an empty unreleased section on top', () => {
    const result = rewriteChangelog(changelog, '0.2.1', '2026-12-09')
    expect(result.indexOf('## [Unreleased]')).toBeLessThan(result.indexOf('## [0.2.1]'))
    expect(result).toContain('- Nothing yet.')
  })

  it('adds the version when there is no unreleased section', () => {
    const result = rewriteChangelog('# Changelog\n\n## [0.1.0] - 2026-12-08\n', '0.2.1', '2026-12-09')
    expect(result).toContain('## [0.2.1] - 2026-12-09')
    expect(result).toContain('## [0.1.0] - 2026-12-08')
  })
})
