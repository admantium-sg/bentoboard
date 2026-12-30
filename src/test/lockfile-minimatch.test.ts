import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

type Lockfile = {
  packages: Record<string, { version?: string }>
}

type Version = [number, number, number]

const ADVISORY_FROM: Version = [11, 0, 0]
const ADVISORY_FLOOR: Version = [11, 0, 25]

function parseVersion(version: string): Version {
  const parts = version.split('.').map((part) => Number(part))
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0]
}

function compare(left: Version, right: Version): number {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) {
      return left[index] - right[index]
    }
  }

  return 0
}

describe('the copies of minimatch in the lockfile', () => {
  it('names no copy that the advisory GHSA-3924-r96c-gp9w reaches', () => {
    const lock = JSON.parse(readFileSync(join(process.cwd(), 'package-lock.json'), 'utf8')) as Lockfile
    const copies = Object.entries(lock.packages).filter(([path]) => path.endsWith('node_modules/minimatch'))

    expect(copies.length).toBeGreaterThan(0)

    const vulnerable = copies.filter(([, entry]) => {
      const version = parseVersion(entry.version ?? '0.0.0')
      return compare(version, ADVISORY_FROM) >= 0 && compare(version, ADVISORY_FLOOR) < 0
    })

    expect(vulnerable.map(([path, entry]) => `${path} ${entry.version}`)).toEqual([])
  })
})
