import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The routes of the file API and the callers in the app.
 *
 * Every route the app calls must exist on the server, and every route on the
 * server must be called by the app — a route nobody calls is dead code.
 */

const SOURCE_ROOT = path.join(process.cwd(), 'src')
const API_ROOT = path.join(SOURCE_ROOT, 'app/api/fs')

/**
 * The routes without a caller in the app.
 *
 * `write` is the low-level write behind the file operations. The document
 * editor writes its documents through the documents API, so the app itself
 * does not call it.
 */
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
    // the routes of the server are not the callers of the server
    if (full === path.join(SOURCE_ROOT, 'app/api')) continue
    // the tests call the routes on purpose, the app does not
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
