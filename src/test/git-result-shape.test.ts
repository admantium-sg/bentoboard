import { describe, expect, it, vi } from 'vitest'

const { fakeExecFile } = vi.hoisted(() => ({
  fakeExecFile: (
    _file: unknown,
    _args: unknown,
    _options: unknown,
    callback: (...values: unknown[]) => void
  ) => callback(null, 'hello', ''),
}))

vi.mock('node:child_process', () => ({
  default: { execFile: fakeExecFile },
  execFile: fakeExecFile,
}))

import { runGit } from '../lib/git/repo'

describe('runGit', () => {
  it('accepts a git result that resolves to a bare stdout string', async () => {
    await expect(runGit({ dir: '/tmp', env: { NODE_ENV: 'test' } }, ['version'])).resolves.toBe('hello')
  })
})
