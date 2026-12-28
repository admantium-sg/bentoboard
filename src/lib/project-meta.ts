import { stringify as stringifyYaml } from 'yaml'

import { BOARD_ROOT } from './board'
import { splitFrontmatter } from './frontmatter'
import { parseRank } from './kanban-order'
import { ORDER_KEY } from './project-order'


export const PROJECT_FILE = 'project.md'

export function projectFilePath(slug: string): string {
  return `${BOARD_ROOT}/${slug}/${PROJECT_FILE}`
}

export const PROJECT_TYPES = ['dev', 'org', 'arc'] as const
export type ProjectType = (typeof PROJECT_TYPES)[number]

export interface ProjectMeta {
  name: string
  type: string | null
  repo: string | null
  order?: number | null
}

export function emptyProjectMeta(slug: string): ProjectMeta {
  return { name: slug, type: null, repo: null, order: null }
}

export function projectTypeLabel(type: string | null | undefined): string | null {
  if (typeof type !== 'string') return null
  const trimmed = type.trim().toLowerCase()
  if (trimmed === '') return null
  return trimmed.slice(0, 3)
}

export function parseProjectMeta(content: string, slug: string): ProjectMeta {
  const { fields } = splitFrontmatter(content)
  if (fields === null) return emptyProjectMeta(slug)

  const read = (key: string): string | null => {
    const field = fields.find((candidate) => candidate.key === key)
    if (field === undefined) return null
    if (typeof field.value !== 'string') return null
    const value = field.value.trim()
    return value === '' ? null : value
  }

  const orderField = fields.find((candidate) => candidate.key.trim().toLowerCase() === ORDER_KEY)
  const order = orderField === undefined ? null : parseRank(orderField.value)

  return {
    name: read('name') ?? slug,
    type: read('type'),
    repo: read('repo'),
    order,
  }
}

export function projectFileContent(meta: ProjectMeta, existing?: string): string {
  const fallback = existing ?? ''
  const { fields, body } = splitFrontmatter(fallback)

  const kept = (fields ?? [])
    .filter((field) => !['name', 'type', 'repo'].includes(field.key))
    .map((field) => ({ key: field.key, value: field.value }))

  const written: { key: string; value: string }[] = [
    { key: 'name', value: meta.name },
  ]
  if (meta.type !== null && meta.type !== '') written.push({ key: 'type', value: meta.type })
  if (meta.repo !== null && meta.repo !== '') written.push({ key: 'repo', value: meta.repo })

  const all: Record<string, unknown> = {}
  for (const field of [...written, ...kept]) {
    all[field.key] = field.value
  }

  const orderKey = Object.keys(all).find((key) => key.toLowerCase() === ORDER_KEY)
  if (orderKey !== undefined) {
    const parsed = parseRank(all[orderKey])
    if (meta.order !== null && meta.order !== undefined) all[orderKey] = meta.order
    else if (parsed !== null) all[orderKey] = parsed
  } else if (meta.order !== null && meta.order !== undefined) {
    all[ORDER_KEY] = meta.order
  }

  const yaml = stringifyYaml(all, { lineWidth: 0 }).replace(/\n+$/, '')

  const trimmedBody = body.replace(/^\s+/, '')
  return `---\n${yaml}\n---\n\n${trimmedBody}`.replace(/\n+$/, '\n')
}
