import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const modeVariables = [
  'BENTOBOARD_MODE',
  'BENTOBOARD_WORKSPACE_FOLDER',
  'BENTOBOARD_AUTH_USER',
  'BENTOBOARD_AUTH_PASSWORD',
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
  'BENTOBOARD_GITLAB_CLIENT_ID',
  'BENTOBOARD_GITLAB_CLIENT_SECRET',
  'BENTOBOARD_APP_ORIGIN',
  'BENTOBOARD_STATE_DIR',
  'BENTOBOARD_PUSH_INTERVAL_MS',
  'BENTOBOARD_GIT_AUTHOR_NAME',
  'BENTOBOARD_GIT_AUTHOR_EMAIL',
  'BENTOBOARD_GITLAB_URL',
]

describe('startup configuration', () => {
  it('starts the standalone server', async () => {
    const packageJson: { scripts: Record<string, string> } = JSON.parse(
      await readFile(path.join(root, 'package.json'), 'utf8')
    )

    expect(packageJson.scripts.start).toBe('node .next/standalone/server.js')
  })

  it('lists every mode variable with a blank value', async () => {
    const envExample = await readFile(path.join(root, '.env.example'), 'utf8')
    const assignments = envExample.split('\n').flatMap((line) => {
      const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line)
      return match === null ? [] : [{ name: match[1], value: match[2] }]
    })

    expect(assignments.map((assignment) => assignment.name).sort()).toEqual([...modeVariables].sort())
    expect(assignments.filter((assignment) => assignment.value !== '')).toEqual([])
  })

  it('does not trace bundled content into the standalone build', async () => {
    const nextConfig = await readFile(path.join(root, 'next.config.ts'), 'utf8')

    expect(nextConfig).not.toContain('outputFileTracingIncludes')
  })

  it('describes the required workspace folder without bundled content', async () => {
    const readme = await readFile(path.join(root, 'README.md'), 'utf8')

    expect(readme).not.toContain('Next includes those files in the standalone server output')
    expect(readme).not.toContain('/tmp/workspace')
    expect(readme).toContain('BENTOBOARD_WORKSPACE_FOLDER')
  })

  it('refuses to start in local mode without a workspace folder', async () => {
    const { loadConfig } = await import('../lib/git/config')

    expect(() => loadConfig({ NODE_ENV: 'test', BENTOBOARD_MODE: 'local' })).toThrow(
      /BENTOBOARD_WORKSPACE_FOLDER/
    )
  })
})
