import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headFile, listTree, readBlob, runGit, type GitRepo } from '@/lib/git/repo'
import {
  assetsFolderFor,
  imageExtension,
  imageFileName,
  imageLinkFor,
  isImagePath,
  MAX_IMAGE_SIZE,
  stripImageReferences,
} from '@/lib/image-assets'
import { readJsonObject, sha256 } from '@/lib/security'
import { gitPathFor, realInside, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'

/**
 * The images of a document — the document editor lists, uploads and deletes them.
 *
 * GET /api/fs/images?document=<path>          — the images of the document
 * POST /api/fs/images                         — an image is uploaded
 * DELETE /api/fs/images                       — an image is deleted, the references go with it
 *
 * The images of a document live in the folder next to it: the sibling
 * `<name>.assets/`. An upload is a commit like every other write.
 */

function relative(root: string, fullPath: string): string {
  return path.relative(root, fullPath).split(path.sep).join('/')
}

/** The images that are in the folder of a document — the folder of `HEAD`. */
async function imagesIn(repo: GitRepo, folder: string): Promise<Array<{ path: string; name: string; size: number }>> {
  // The folder is a tree of `HEAD`: its content is listed by the id of the tree.
  const trees = await listTree(repo, 'HEAD', folder)
  const tree = trees.find((entry) => entry.type === 'tree')
  if (tree === undefined) return []
  const entries = await listTree(repo, tree.oid, '')
  return entries
    .filter((entry) => entry.type === 'blob' && isImagePath(entry.path))
    .map((entry) => ({
      path: `${tree.path}/${entry.path}`,
      name: path.basename(entry.path),
      size: entry.size,
    }))
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const documentPath = searchParams.get('document')
    if (!documentPath) return NextResponse.json({ error: 'document required' }, { status: 400 })

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    realInside(workspaceRoot, documentPath)

    const folder = assetsFolderFor(documentPath)
    const gitFolder = gitPathFor(workspaceRoot, path.join(workspaceRoot, folder))
    return NextResponse.json({ folder, images: await imagesIn(workspace.repo, gitFolder) })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) return httpErrorResponse(error)
    console.error('Error in /api/fs/images GET:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { document, name, content } = body
    if (typeof document !== 'string' || !document || typeof name !== 'string' || !name) {
      return NextResponse.json({ error: 'document and name required' }, { status: 400 })
    }
    if (typeof content !== 'string' || content === '') {
      return NextResponse.json({ error: 'content required' }, { status: 400 })
    }

    const extension = imageExtension(name)
    if (extension === null) {
      return NextResponse.json(
        { error: 'Only PNG and JPEG images are supported', allowed: ['.png', '.jpg', '.jpeg'] },
        { status: 400 }
      )
    }

    const data = Buffer.from(content, 'base64')
    if (data.length === 0) {
      return NextResponse.json({ error: 'The image is empty' }, { status: 400 })
    }
    if (data.length > MAX_IMAGE_SIZE) {
      return NextResponse.json({ error: 'Image too large', maxSize: MAX_IMAGE_SIZE }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    realInside(workspaceRoot, document)

    const folder = assetsFolderFor(document)
    const folderPath = path.join(workspaceRoot, folder)
    const taken = fs.existsSync(folderPath)
      ? fs.readdirSync(folderPath).filter((entry) => isImagePath(entry))
      : []
    const fileName = imageFileName(name, taken)
    const imagePath = path.join(folder, fileName)
    const fullPath = path.join(workspaceRoot, imagePath)
    const gitPath = gitPathFor(workspaceRoot, fullPath)

    return await runSerialized(workspaceRoot, async () => {
      let tempPath: string | undefined
      try {
        if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true })
        tempPath = uuidTempPath(folderPath, fileName)
        fs.writeFileSync(tempPath, data)
        fs.renameSync(tempPath, fullPath)
        tempPath = undefined

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', gitPath])
        const changed = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (changed.length > 0) await commitAndPublish(workspace, changed, `fs: upload ${imagePath}`)

        return NextResponse.json({
          success: true,
          path: imagePath,
          name: fileName,
          link: imageLinkFor(document, imagePath),
          size: data.length,
        })
      } catch (error) {
        if (tempPath !== undefined) fs.rmSync(tempPath, { force: true })
        await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
        fs.rmSync(fullPath, { force: true })
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) return httpErrorResponse(error)
    console.error('Error in /api/fs/images POST:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = await readJsonObject(request)
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

    const { document, image, content, expectedHash } = body
    if (typeof document !== 'string' || !document || typeof image !== 'string' || !image) {
      return NextResponse.json({ error: 'document and image required' }, { status: 400 })
    }

    const workspace = await workspaceGitForRequest(request)
    const workspaceRoot = workspace.repo.dir
    const repo: GitRepo = workspace.repo
    const documentFull = realInside(workspaceRoot, document)
    const documentGit = gitPathFor(workspaceRoot, documentFull)

    // The image belongs to the folder of the document: nothing else can be deleted.
    const folder = assetsFolderFor(document)
    const imageFull = realInside(workspaceRoot, image)
    if (relative(workspaceRoot, path.dirname(imageFull)) !== relative(workspaceRoot, path.join(workspaceRoot, folder))) {
      return NextResponse.json({ error: 'The image does not belong to the document' }, { status: 400 })
    }

    const imageGit = gitPathFor(workspaceRoot, imageFull)
    const next = typeof content === 'string' ? stripImageReferences(content, image) : null

    return await runSerialized(workspaceRoot, async () => {
      let mutating = false
      try {
        // The document is the one the client read: a changed file is a conflict.
        const current = await headFile(repo, documentGit)
        const currentContent = current === null ? '' : await readBlob(repo, current.oid)
        if (typeof expectedHash === 'string' && sha256(currentContent) !== expectedHash) {
          return NextResponse.json(
            {
              error: 'Conflict detected',
              message: 'File has been modified since you started editing',
              currentHash: sha256(currentContent),
            },
            { status: 409 }
          )
        }

        const changed: string[] = []

        // The document is saved without the references to the image.
        if (next !== null && next !== currentContent) {
          const tempPath = uuidTempPath(path.dirname(documentFull), document)
          fs.writeFileSync(tempPath, next, 'utf-8')
          fs.renameSync(tempPath, documentFull)
          mutating = true
          changed.push(documentGit)
        }

        if (fs.existsSync(imageFull)) {
          fs.unlinkSync(imageFull)
          mutating = true
          changed.push(imageGit)
        }

        if (changed.length > 0) {
          const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', ...changed])
          const dirty = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
          if (dirty.length > 0) await commitAndPublish(workspace, dirty, `fs: delete ${image}`)
        }

        return NextResponse.json({
          success: true,
          path: image,
          content: next,
          hash: next === null ? sha256(currentContent) : sha256(next),
        })
      } catch (error) {
        if (mutating) {
          await runGit(repo, ['reset', 'HEAD', '--', ...[documentGit, imageGit]]).catch(() => '')
          await runGit(repo, ['checkout', 'HEAD', '--', ...[documentGit, imageGit]]).catch(() => '')
        }
        throw error
      }
    })
  } catch (error) {
    const unsafeStatus = unsafePathStatus(error)
    if (unsafeStatus) return NextResponse.json({ error: 'Invalid path' }, { status: unsafeStatus })
    if (error instanceof HttpError) return httpErrorResponse(error)
    console.error('Error in /api/fs/images DELETE:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
