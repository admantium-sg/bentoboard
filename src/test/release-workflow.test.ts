import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface ReleaseWorkflow {
  on: { push: { branches: string[] } }
  permissions: Record<string, string>
  jobs: Record<string, { steps: { name?: string; run?: string }[] }>
}

const WORKFLOW = join(process.cwd(), '.github/workflows/release.yml')
const source = readFileSync(WORKFLOW, 'utf8')
const workflow = parse(source) as ReleaseWorkflow

describe('the release workflow', () => {
  it('runs on a push to main', () => {
    expect(workflow.on.push.branches).toContain('main')
  })

  it('may write to the repository and read the pull requests', () => {
    expect(workflow.permissions.contents).toBe('write')
    expect(workflow.permissions['pull-requests']).toBe('read')
  })

  it('plans the release from the commits', () => {
    expect(source).toContain('scripts/release-version.mts --plan')
  })

  it('writes the version and moves the changelog', () => {
    expect(source).toContain('npm version "$VERSION" --no-git-tag-version')
    expect(source).toContain('scripts/release-version.mts --changelog "$VERSION"')
  })

  it('commits the version on main', () => {
    expect(source).toContain('chore(release): the version $VERSION')
    expect(source).toContain('git push origin HEAD:main')
  })

  it('takes the notes from the merged pull request', () => {
    expect(source).toContain('/pulls')
    expect(source).toContain('release-notes.md')
  })

  it('tags the version commit and pushes the tag', () => {
    expect(source).toContain('git config user.name "devcon"')
    expect(source).toContain('git config user.email "devcon@admantium.com"')
    expect(source).toContain('git tag -a "v$VERSION"')
    expect(source).toContain('git push origin "v$VERSION"')
  })

  it('attaches the zip of the source', () => {
    expect(source).toContain('git archive --format=zip')
    expect(source).toContain('bentoboard-v$VERSION-source.zip')
  })

  it('creates the release with the notes and the asset', () => {
    expect(source).toContain('gh release create "v$VERSION"')
    expect(source).toContain('--notes-file release-notes.md')
  })

  it('does nothing without a releasable change', () => {
    expect(source).toContain("if: steps.plan.outputs.version == ''")
    expect(source).toContain('no version, no release')
  })
})
