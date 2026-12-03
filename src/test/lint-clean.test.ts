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
})
