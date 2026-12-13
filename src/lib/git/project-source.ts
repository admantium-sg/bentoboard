import 'server-only'

import { BOARD_ROOT } from '../board'
import { emptyProjectMeta, parseProjectMeta, projectFilePath, type ProjectMeta } from '../project-meta'
import { headFile, readBlob, type GitRepo } from './repo'
import { subdirectoryNames } from './ticket-source'
import { isSafeSegment } from '../path-guard'

/**
 * The projects of the workspace, read from HEAD.
 *
 * A project is a folder under `projects/`. Its metadata lives in the
 * `project.md` of the folder — the type, the repository and the order of the
 * project on the overview. A project without the file has no metadata.
 */

export interface ProjectSource {
  /** The slug of the project — the name of its folder. */
  slug: string
  /** The metadata out of the `project.md` of the project. */
  meta: ProjectMeta
  /** The content of the `project.md` in HEAD, null when the project has none. */
  content: string | null
}

/** The names of the folders under `projects/`, without the folder of the sessions. */
export async function projectSlugs(workspaceRoot: string): Promise<string[]> {
  const dirs = await subdirectoryNames(workspaceRoot, BOARD_ROOT)
  return dirs.filter((name) => isSafeSegment(name) && name !== 'sessions')
}

/**
 * The metadata of a project, read from its `project.md` in HEAD.
 * A project without the file has no type, no repository and no order.
 */
export async function readProjectMeta(repo: GitRepo, slug: string): Promise<ProjectMeta> {
  const file = await headFile(repo, projectFilePath(slug))
  if (file === null) return emptyProjectMeta(slug)
  try {
    const content = await readBlob(repo, file.oid)
    return parseProjectMeta(content, slug)
  } catch {
    return emptyProjectMeta(slug)
  }
}

/**
 * The content of the `project.md` of a project, read from HEAD.
 * A project without the file gives `null`.
 */
export async function readProjectFile(repo: GitRepo, slug: string): Promise<string | null> {
  const file = await headFile(repo, projectFilePath(slug))
  if (file === null) return null
  try {
    return await readBlob(repo, file.oid)
  } catch {
    return null
  }
}

/** The projects of the workspace with their metadata. */
export async function listProjects(repo: GitRepo, workspaceRoot: string): Promise<ProjectSource[]> {
  const slugs = await projectSlugs(workspaceRoot)
  return Promise.all(
    slugs.map(async (slug) => {
      const content = await readProjectFile(repo, slug)
      const meta = content === null ? emptyProjectMeta(slug) : parseProjectMeta(content, slug)
      return { slug, meta, content }
    })
  )
}
