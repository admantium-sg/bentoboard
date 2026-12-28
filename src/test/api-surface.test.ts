import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'


const SOURCE_ROOT = path.join(process.cwd(), 'src')
const API_ROOT = path.join(SOURCE_ROOT, 'app/api/fs')

const ROUTES_WITHOUT_A_CALLER = ['write']

async function routeDirectories(): Promise<string[]> {
  const entries = await readdir(API_ROOT, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (full === path.join(SOURCE_ROOT, 'app/api')) continue
    if (full === path.join(SOURCE_ROOT, 'test')) continue
    if (entry.isDirectory()) {
      files.push(...(await sourceFiles(full)))
      continue
    }
    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) files.push(full)
  }
  return files
}

async function calledRoutes(): Promise<Set<string>> {
  const called = new Set<string>()
  for (const file of await sourceFiles(SOURCE_ROOT)) {
    const content = await readFile(file, 'utf-8')
    for (const match of content.matchAll(/\/api\/fs\/([a-z-]+)/g)) {
      called.add(match[1])
    }
  }
  return called
}

describe('the routes of the file API', () => {
  it('are all called by the app', async () => {
    const routes = await routeDirectories()
    const called = await calledRoutes()

    const unused = routes.filter((route) => !called.has(route) && !ROUTES_WITHOUT_A_CALLER.includes(route))
    expect(unused).toEqual([])
  })

  it('are all there, when the app calls them', async () => {
    const routes = await routeDirectories()
    const called = await calledRoutes()

    const missing = [...called].filter((route) => !routes.includes(route)).sort()
    expect(missing).toEqual([])
  })

  it('are named after the views they serve', async () => {
    expect(await routeDirectories()).toEqual([
      'delete',
      'file',
      'file-explorer',
      'file-list',
      'images',
      'mkdir',
      'raw',
      'read',
      'write',
    ])
  })
})
