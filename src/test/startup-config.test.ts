import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const variables = [
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
  'BENTOBOARD_APP_ORIGIN',
  'BENTOBOARD_ROOT_DIR',
  'BENTOBOARD_STATE_DIR',
  'BENTOBOARD_PUSH_INTERVAL_MS',
  'BENTOBOARD_GIT_AUTHOR_NAME',
  'BENTOBOARD_GIT_AUTHOR_EMAIL',
]

describe('startup configuration', () => {
  it('starts the standalone server', async () => {
    const packageJson: { scripts: Record<string, string> } = JSON.parse(
      await readFile(path.join(root, 'package.json'), 'utf8')
    )

    expect(packageJson.scripts.start).toBe('node .next/standalone/server.js')
  })

  it('lists every GitHub variable with a blank value', async () => {
    const envExample = await readFile(path.join(root, '.env.example'), 'utf8')
    const assignments = envExample.split('\n').flatMap((line) => {
      const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line)
      return match === null ? [] : [{ name: match[1], value: match[2] }]
    })

    expect(assignments.map((assignment) => assignment.name).sort()).toEqual([...variables].sort())
    expect(assignments.filter((assignment) => assignment.value !== '')).toEqual([])
  })

  it('does not trace bundled content into the standalone build', async () => {
    const nextConfig = await readFile(path.join(root, 'next.config.ts'), 'utf8')

    expect(nextConfig).not.toContain('outputFileTracingIncludes')
  })

  it('describes GitHub-backed workspaces without mentioning local mode', async () => {
    const readme = await readFile(path.join(root, 'README.md'), 'utf8')

    expect(readme).not.toContain('BENTOBOARD_MODE')
    expect(readme).not.toContain('HTTP Basic')
  })

  it('names the legacy variables only as the removed ones', async () => {
    const readme = await readFile(path.join(root, 'README.md'), 'utf8')
    const development = await readFile(path.join(root, 'DEVELOPMENT.md'), 'utf8')

    // The legacy variables may be named in the migration hint, but they are
    // never offered as a setting.
    expect(readme).not.toContain('BENTOBOARD_WORKSPACE_FOLDER')
    expect(development).not.toMatch(/^\s*BENTOBOARD_WORKSPACE_FOLDER=/m)
    expect(development).not.toMatch(/^\s*NEXT_PUBLIC_BENTOBOARD_WORKSPACE_FOLDER=/m)
    expect(development).toContain('BENTOBOARD_WORKSPACE_FOLDER')
  })
})
