import 'server-only'

import fs from 'fs'
import path from 'path'

import { commitAndPublish } from './git/publish'
import { runSerialized } from './git/queue'
import { headFile, readBlob, runGit, workingCopyDiffers } from './git/repo'
import { gitPathFor, realInside, uuidTempPath } from './path-guard'
import { sha256 } from './security'
import { HttpError, type WorkspaceGit } from './workspace-request'


export interface WrittenDocument {
  hash: string
  modifiedAt: string
  path: string
  changed: boolean
}

export async function writeDocument(
  workspace: WorkspaceGit,
  docPath: string,
  content: string,
  expectedHash?: string
): Promise<WrittenDocument> {
  const workspaceRoot = workspace.repo.dir
  const repo = workspace.repo
  const fullPath = realInside(workspaceRoot, docPath)
  const gitPath = gitPathFor(workspaceRoot, fullPath)

  return await runSerialized(workspaceRoot, async () => {
    let tempPath: string | undefined
    let existed = false
    let mutating = false
    try {
      const current = await headFile(repo, gitPath)
      existed = current !== null
      const currentContent = current === null ? '' : await readBlob(repo, current.oid)
      const currentHash = sha256(currentContent)

      if (typeof expectedHash === 'string') {
        if (currentHash !== expectedHash) {
          throw new HttpError(409, 'File has been modified since you started editing')
        }
      } else if (expectedHash !== undefined || existed) {
        throw new HttpError(400, 'content and expectedHash are required')
      }

      if (current !== null && workingCopyDiffers(fullPath, currentContent)) {
        throw new HttpError(409, 'The file has uncommitted changes')
      }

      const parentDir = path.dirname(fullPath)
      if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true })
      tempPath = uuidTempPath(parentDir, path.basename(fullPath))
      mutating = true
      fs.writeFileSync(tempPath, content, 'utf-8')
      fs.renameSync(tempPath, fullPath)
      tempPath = undefined

      const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', gitPath])
      const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
      if (changed.length > 0) await commitAndPublish(workspace, changed, `docs: write ${docPath}`)

      return {
        hash: sha256(content),
        modifiedAt: new Date().toISOString(),
        path: docPath,
        changed: changed.length > 0,
      }
    } catch (error) {
      if (tempPath !== undefined) fs.rmSync(tempPath, { force: true })
      if (mutating) {
        await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
        if (existed) await runGit(repo, ['checkout', 'HEAD', '--', gitPath]).catch(() => '')
        else fs.rmSync(fullPath, { force: true })
      }
      throw error
    }
  })
}
