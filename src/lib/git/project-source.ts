import 'server-only'

import { BOARD_ROOT } from '../board'
import { emptyProjectMeta, parseProjectMeta, projectFilePath, type ProjectMeta } from '../project-meta'
import { headFile, readBlob, type GitRepo } from './repo'
import { subdirectoryNames } from './ticket-source'
import { isSafeSegment } from '../path-guard'


export interface ProjectSource {
  slug: string
  meta: ProjectMeta
  content: string | null
}

export async function projectSlugs(workspaceRoot: string): Promise<string[]> {
  const dirs = await subdirectoryNames(workspaceRoot, BOARD_ROOT)
  return dirs.filter((name) => isSafeSegment(name) && name !== 'sessions')
}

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

export async function readProjectFile(repo: GitRepo, slug: string): Promise<string | null> {
  const file = await headFile(repo, projectFilePath(slug))
  if (file === null) return null
  try {
    return await readBlob(repo, file.oid)
  } catch {
    return null
  }
}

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
