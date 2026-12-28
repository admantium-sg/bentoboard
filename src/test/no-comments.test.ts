import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.mjs', '.js']
const SOURCE_FILES = [
  path.join(ROOT, 'scripts/release-version.mts'),
  path.join(ROOT, 'next.config.ts'),
  path.join(ROOT, 'vitest.config.mts'),
  path.join(ROOT, 'postcss.config.mjs'),
  path.join(ROOT, 'eslint.config.mjs'),
]

function filesIn(directory: string): string[] {
  const found: string[] = []
  for (const name of readdirSync(directory)) {
    const full = path.join(directory, name)
    if (statSync(full).isDirectory()) found.push(...filesIn(full))
    else if (SOURCE_EXTENSIONS.some((extension) => name.endsWith(extension))) found.push(full)
  }
  return found
}

function scriptKindOf(file: string): ts.ScriptKind {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX
  if (file.endsWith('.ts') || file.endsWith('.mts')) return ts.ScriptKind.TS
  return ts.ScriptKind.JS
}

function commentsOf(file: string): string[] {
  const text = readFileSync(file, 'utf-8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKindOf(file))
  const found: string[] = []
  const seen = new Set<string>()
  const report = (start: number, end: number) => {
    const key = `${start}:${end}`
    if (seen.has(key)) return
    seen.add(key)
    const { line } = source.getLineAndCharacterOfPosition(start)
    found.push(`${path.relative(ROOT, file)}:${line + 1}`)
  }
  const visit = (node: ts.Node) => {
    if (ts.isJsxExpression(node) && !node.expression) {
      const inner = text.slice(node.getStart(source) + 1, node.getEnd() - 1)
      if (inner.includes('//') || inner.includes('/*')) report(node.getStart(source), node.getEnd())
    }
    for (const child of node.getChildren(source)) {
      for (const range of ts.getLeadingCommentRanges(text, child.pos) ?? []) report(range.pos, range.end)
      for (const range of ts.getTrailingCommentRanges(text, child.end) ?? []) report(range.pos, range.end)
      visit(child)
    }
  }
  visit(source)
  for (const range of ts.getTrailingCommentRanges(text, source.getEnd()) ?? []) report(range.pos, range.end)
  return found
}

function sourceFiles(): string[] {
  const hostRewroteConfig = readdirSync(ROOT).some((name) => name.endsWith('.next.config.ts'))
  const files = filesIn(path.join(ROOT, 'src')).concat(SOURCE_FILES)
  return files.filter((file) => !(hostRewroteConfig && file === path.join(ROOT, 'next.config.ts')))
}

describe('the comments of the source', () => {
  it('finds no comment in the source of the app', () => {
    const found = sourceFiles().flatMap((file) => commentsOf(file))

    expect(found).toEqual([])
  })
})
