import { stringify as stringifyYaml } from 'yaml'

import { BOARD_ROOT } from './board'
import { splitFrontmatter } from './frontmatter'

/**
 * The metadata of a project.
 *
 * A project carries a `project.md` at its root:
 *
 * ```
 * bentoboard/projects/<slug>/project.md
 * ---
 * name: bentoboard
 * type: dev
 * repo: github.com/admantium-sg/bentoboard
 * ---
 *
 * Goals, notes, free text.
 * ```
 *
 * The file lives at the project root, next to the phase folders — it is never read
 * as a ticket.
 */

/** The name of the file that holds the metadata of a project. */
export const PROJECT_FILE = 'project.md'

/** The path of the metadata file of a project, relative to the board root. */
export function projectFilePath(slug: string): string {
  return `${BOARD_ROOT}/${slug}/${PROJECT_FILE}`
}

/** The known project types. Any other value renders too, trimmed to three characters. */
export const PROJECT_TYPES = ['dev', 'org', 'arc'] as const
export type ProjectType = (typeof PROJECT_TYPES)[number]

export interface ProjectMeta {
  /** The slug of the project. */
  name: string
  /** The type of the project, or null when the file carries none. */
  type: string | null
  /** The code repository, without the protocol. Only for a `dev` project. */
  repo: string | null
}

/** The metadata of a project without a `project.md`. */
export function emptyProjectMeta(slug: string): ProjectMeta {
  return { name: slug, type: null, repo: null }
}

/**
 * The label of a type: the first three characters, lowercase.
 * `organization` becomes `org`, `dev` stays `dev`.
 */
export function projectTypeLabel(type: string | null | undefined): string | null {
  if (typeof type !== 'string') return null
  const trimmed = type.trim().toLowerCase()
  if (trimmed === '') return null
  return trimmed.slice(0, 3)
}

/**
 * Read the metadata of a project from the content of its `project.md`.
 *
 * A file without frontmatter, an empty frontmatter and a malformed frontmatter all
 * come back without an error — the metadata is then empty.
 */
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

  return {
    name: read('name') ?? slug,
    type: read('type'),
    repo: read('repo'),
  }
}

/**
 * Write the metadata of a project into a `project.md`.
 *
 * The body and the frontmatter keys the app does not own are kept: only `name`,
 * `type` and `repo` are written.
 */
export function projectFileContent(meta: ProjectMeta, existing?: string): string {
  const fallback = existing ?? ''
  const { fields, body } = splitFrontmatter(fallback)

  // The keys that are not owned by the app stay as they are.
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

  const yaml = stringifyYaml(all, { lineWidth: 0 }).replace(/\n+$/, '')

  const trimmedBody = body.replace(/^\s+/, '')
  return `---\n${yaml}\n---\n\n${trimmedBody}`.replace(/\n+$/, '\n')
}
