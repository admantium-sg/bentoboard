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

  it('takes the version from package.json', () => {
    expect(source).toContain("require('./package.json').version")
  })

  it('fails when the merge did not bump the version', () => {
    expect(source).toContain('releases/latest')
    expect(source).toContain('did not bump the version')
  })

  it('takes the notes from the merged pull request', () => {
    expect(source).toContain('/pulls')
    expect(source).toContain('release-notes.md')
  })

  it('tags the merge commit and pushes the tag', () => {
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

  it('leaves the tag to the workflow — the version scripts write no tag', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
    }
    expect(pkg.scripts['release:patch']).toContain('--no-git-tag-version')
    expect(pkg.scripts['release:minor']).toContain('--no-git-tag-version')
    expect(pkg.scripts['release:major']).toContain('--no-git-tag-version')
  })
})
