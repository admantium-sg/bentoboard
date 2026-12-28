import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'


const SOURCE_ROOT = path.join(process.cwd(), 'src')
const APP_ROOT = path.join(SOURCE_ROOT, 'app')
const API_ROOT = path.join(APP_ROOT, 'api')
const SPEC_FILE = path.join(process.cwd(), 'SPEC.md')

const SECTION = '## 12. The contract of the API'

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

interface Route {
  method: string
  path: string
}

interface ContractRow {
  method: string
  route: string
  parameters: string
  answer: string
}

async function routeFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await routeFiles(full)))
    else if (entry.name === 'route.ts') files.push(full)
  }
  return files.sort()
}

async function routesOfTheApp(): Promise<Route[]> {
  const routes: Route[] = []
  for (const file of await routeFiles(API_ROOT)) {
    const source = await readFile(file, 'utf-8')
    const relative = path.relative(APP_ROOT, file).split(path.sep).join('/')
    const routePath = `/${relative.replace(/\/?route\.ts$/, '')}`
    for (const method of METHODS) {
      if (new RegExp(`export async function ${method}\\b`).test(source)) {
        routes.push({ method, path: routePath })
      }
    }
  }
  return routes
}

function contractRows(specification: string): ContractRow[] {
  const start = specification.indexOf(SECTION)
  expect(start).toBeGreaterThan(-1)

  const rest = specification.slice(start)
  const end = rest.indexOf('\n## ')
  const section = end === -1 ? rest : rest.slice(0, end)

  const rows: ContractRow[] = []
  for (const line of section.split('\n')) {
    if (!line.startsWith('|')) continue
    const cells = line.split('|').map((cell) => cell.trim())
    if (cells.length < 6) continue
    const method = cells[1]
    if (!METHODS.includes(method)) continue
    rows.push({ method, route: cells[2], parameters: cells[3], answer: cells[4] })
  }
  return rows
}

function pathParameters(route: string): string[] {
  return [...route.matchAll(/\[(?:\.\.\.)?([^\]]+)\]/g)].map((match) => match[1])
}

describe('the contract of the API', () => {
  it('names every route of the app', async () => {
    const specification = await readFile(SPEC_FILE, 'utf-8')
    const rows = contractRows(specification)
    const routes = await routesOfTheApp()

    const missing = routes
      .filter((route) => !rows.some((row) => row.method === route.method && row.route === `\`${route.path}\``))
      .map((route) => `${route.method} ${route.path}`)

    expect(missing).toEqual([])
  })

  it('names the shape of the answer of every route', async () => {
    const specification = await readFile(SPEC_FILE, 'utf-8')
    const rows = contractRows(specification)
    const routes = await routesOfTheApp()

    const withoutShape = routes
      .filter((route) => {
        const row = rows.find((candidate) => candidate.method === route.method && candidate.route === `\`${route.path}\``)
        return row === undefined || !/`[^`]+`/.test(row.answer)
      })
      .map((route) => `${route.method} ${route.path}`)

    expect(withoutShape).toEqual([])
  })

  it('names the parameters of every route', async () => {
    const specification = await readFile(SPEC_FILE, 'utf-8')
    const rows = contractRows(specification)
    const routes = await routesOfTheApp()

    const withoutParameters = routes
      .filter((route) => {
        const row = rows.find((candidate) => candidate.method === route.method && candidate.route === `\`${route.path}\``)
        if (row === undefined) return false
        return pathParameters(route.path).some((parameter) => !row.parameters.includes(`\`${parameter}\``))
      })
      .map((route) => `${route.method} ${route.path}`)

    expect(withoutParameters).toEqual([])
  })

  it('names no route that the app does not have', async () => {
    const specification = await readFile(SPEC_FILE, 'utf-8')
    const rows = contractRows(specification)
    const routes = await routesOfTheApp()

    const unknown = rows
      .filter((row) => !routes.some((route) => route.method === row.method && route.path === row.route.replace(/`/g, '')))
      .map((row) => `${row.method} ${row.route}`)

    expect(unknown).toEqual([])
  })
})
