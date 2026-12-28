import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { WORKSPACE_FOLDER_NAMES, WORKSPACE_ROOTS } from '../lib/board'


const root = process.cwd()

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
}

function readmeText(): Promise<string> {
  return readFile(path.join(root, 'README.md'), 'utf8')
}

function specText(): Promise<string> {
  return readFile(path.join(root, 'SPEC.md'), 'utf8')
}

function foldersInReadme(readme: string): { names: string[]; count: number } {
  const line = readme
    .split('\n')
    .find((candidate) => /holds\s+\w+\s+workspaces?:/.test(candidate))
  expect(line, 'the README names the folders of the workspace').toBeDefined()

  const sentence = line!.match(/holds\s+(\w+)\s+workspaces?:([^.]*)\./)
  expect(sentence, 'the README names the folders of the workspace in a sentence').not.toBeNull()

  const names = [...sentence![2].matchAll(/`([^`]+)`/g)]
    .map((match) => match[1].replace(/\/$/, ''))
    .filter((name) => name.length > 0)

  const word = sentence![1]
  return { names, count: NUMBER_WORDS[word.toLowerCase()] ?? -1 }
}

function foldersInSpec(spec: string): string[] {
  const lines = spec.split('\n')
  const header = lines.findIndex((line) => /holds\s+\w+\s+folders,\s+each\s+a\s+workspace/.test(line))
  expect(header, 'the SPEC names the folders of the workspace').toBeGreaterThan(-1)

  const names: string[] = []
  for (const line of lines.slice(header + 1)) {
    if (line.startsWith('## ')) break
    if (!line.startsWith('|')) continue
    const cell = line.trim().split('|')[1]?.trim() ?? ''
    const name = cell.match(/^`([A-Za-z0-9_-]+)\/`$/)?.[1]
    if (name !== undefined) names.push(name)
  }
  return names
}

describe('the documentation of the workspace folders', () => {
  it('names the same folders as the code', async () => {
    const expected = WORKSPACE_ROOTS.map((workspaceRoot) => workspaceRoot.split('/').pop() as string)
    const readme = await readmeText()

    expect(foldersInReadme(readme).names).toEqual(expected)
    expect(expected).toEqual([...WORKSPACE_FOLDER_NAMES])
  })

  it('names the same folders in the spec', async () => {
    const expected = WORKSPACE_ROOTS.map((workspaceRoot) => workspaceRoot.split('/').pop() as string)
    const spec = await specText()

    expect(foldersInSpec(spec)).toEqual(expected)
  })

  it('counts the folders of the readme as it names them', async () => {
    const readme = await readmeText()
    const { names, count } = foldersInReadme(readme)

    expect(count).toBe(names.length)
  })
})
