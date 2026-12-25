import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadESLint } from 'eslint'

describe('lint output', () => {
  it('reports no warnings or errors', async () => {
    const ESLint = await loadESLint()
    const eslint = new ESLint()
    const results = await eslint.lintFiles(['.'])
    const problems = results.flatMap((result) => result.messages.map((message) => {
      const rule = message.ruleId ?? 'fatal'
      return `${result.filePath}:${message.line ?? 0} ${rule}`
    }))

    expect(problems).toEqual([])
  }, 120000)

  it('lints the config of the repository and skips the file that the host writes', async () => {
    const ESLint = await loadESLint()
    const eslint = new ESLint()

    // The host writes a copy of the config next to it and puts a wrapper in its
    // place: only then the file of the repository is skipped.
    const hostWroteACopy = readdirSync(process.cwd()).some((name) => name.endsWith('.next.config.ts'))

    expect(await eslint.isPathIgnored('next.config.ts')).toBe(hostWroteACopy)
    // The copy of the host is never a file of the repository.
    expect(await eslint.isPathIgnored('build.next.config.ts')).toBe(true)
  }, 120000)
})
