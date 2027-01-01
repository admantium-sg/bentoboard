import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE = readFileSync(path.join(process.cwd(), 'src/proxy.ts'), 'utf-8')
const SPEC = readFileSync(path.join(process.cwd(), 'SPEC.md'), 'utf-8')

function publicPaths(): string[] {
  const declaration = SOURCE.match(/PUBLIC_PATHS = new Set\(\[([\s\S]*?)\]\)/)
  if (declaration === null) return []
  return [...declaration[1].matchAll(/'([^']+)'/g)].map((entry) => entry[1])
}

describe('the public paths of the app', () => {
  it('holds a list of paths', () => {
    expect(publicPaths().length).toBeGreaterThan(0)
  })

  it('names every public path of the guard in the spec', () => {
    for (const entry of publicPaths()) {
      expect(SPEC).toContain(`\`${entry}\``)
    }
  })

  it('names the connect page as a public path', () => {
    expect(publicPaths()).toContain('/connect')
    expect(SPEC).toContain('`/connect`')
  })
})
