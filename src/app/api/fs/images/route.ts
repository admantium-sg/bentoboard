import { NextRequest, NextResponse } from 'next/server'
import 'server-only'
import fs from 'fs'
import path from 'path'

import { commitAndPublish } from '@/lib/git/publish'
import { runSerialized } from '@/lib/git/queue'
import { headFile, listTree, readBlob, runGit, type GitRepo } from '@/lib/git/repo'
import {
  assetsFolderFor,
  imageAnchor,
  imageExtension,
  imageFileName,
  imageLinkFor,
  isImagePath,
  MAX_IMAGE_SIZE,
  stripImageReferences,
} from '@/lib/image-assets'
import { readJsonObject, sha256 } from '@/lib/security'
import { MAX_FILE_SIZE } from '@/lib/file-size'
import { gitPathFor, realInside, unsafePathStatus, uuidTempPath } from '@/lib/path-guard'
import { HttpError, httpErrorResponse, workspaceGitForRequest } from '@/lib/workspace-request'
import { listWorkspaceTree, workspaceTreeishes } from '@/lib/workspace-read'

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

/** The write of the document that goes with an upload. */
interface DocumentWrite {
  /** The text of the document before the anchor of the picture. */
  before: string
  /** The text of the document after the anchor of the picture. */
  after: string
  /** The alt text of the anchor. */
  alt: string
  /** The hash of the document as the client read it. */
  expectedHash?: string
}

/**
 * The write of the document that the client asks for.
 *
 * `null` says that the client does not want the document to be written — the
 * picture is stored on its own. `undefined` says that the write is malformed.
 */
function documentWriteFrom(body: Record<string, unknown>): DocumentWrite | null | undefined {
  const write = body.write
  if (write === undefined || write === null) return null
  if (typeof write !== 'object') return undefined
  const candidate = write as Record<string, unknown>
  if (typeof candidate.before !== 'string' || typeof candidate.after !== 'string') return undefined
  if (typeof candidate.alt !== 'string') return undefined
  return {
    before: candidate.before,
    after: candidate.after,
    alt: candidate.alt,
    expectedHash: typeof candidate.expectedHash === 'string' ? candidate.expectedHash : undefined,
  }
}

/** The images that are in the folder of a document — the folder of the workspace. */
async function imagesIn(
  repo: GitRepo,
  treeishes: string[],
  folder: string
): Promise<Array<{ path: string; name: string; size: number }>> {
  // The folder is a tree of the workspace: its content is listed by the id of the
  // tree. The commits are read in order, so the list names the file that the raw
  // route serves.
  const found = await listWorkspaceTree(repo, treeishes, folder)
  if (found === null) return []
  const tree = found.tree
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
    const treeishes = await workspaceTreeishes(workspace.repo, workspace.branch)
    return NextResponse.json({ folder, images: await imagesIn(workspace.repo, treeishes, gitFolder) })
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

    const write = documentWriteFrom(body)
    if (write === undefined) {
      return NextResponse.json({ error: 'write must carry before, after and alt' }, { status: 400 })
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
    const link = imageLinkFor(document, imagePath)

    return await runSerialized(workspaceRoot, async () => {
      let tempPath: string | undefined
      let documentFull: string | undefined
      let documentGit: string | undefined
      let documentContent: string | null = null
      try {
        // The document that goes with the picture is checked before the picture is
        // written: a conflict must not leave an image in the working copy.
        if (write !== null) {
          documentFull = realInside(workspaceRoot, document)
          documentGit = gitPathFor(workspaceRoot, documentFull)
          const current = await headFile(repo, documentGit)
          const currentContent = current === null ? '' : await readBlob(repo, current.oid)
          if (write.expectedHash !== undefined && sha256(currentContent) !== write.expectedHash) {
            return NextResponse.json(
              {
                error: 'Conflict detected',
                message: 'File has been modified since you started editing',
                currentHash: sha256(currentContent),
              },
              { status: 409 }
            )
          }
          // The document goes with the picture: its size is the size that the
          // route of the documents allows for a document.
          documentContent = write.before + imageAnchor(write.alt, link) + write.after
          if (Buffer.byteLength(documentContent, 'utf8') > MAX_FILE_SIZE) {
            return NextResponse.json(
              { error: 'Content too large', maxSize: MAX_FILE_SIZE },
              { status: 400 }
            )
          }
        }

        if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true })
        tempPath = uuidTempPath(folderPath, fileName)
        fs.writeFileSync(tempPath, data)
        fs.renameSync(tempPath, fullPath)
        tempPath = undefined

        // The link of the picture goes into the document — in the same commit as
        // the picture, so a picture never sits in the repository without a link.
        const changed: string[] = [gitPath]
        if (documentContent !== null && documentFull !== undefined && documentGit !== undefined) {
          const documentDir = path.dirname(documentFull)
          if (!fs.existsSync(documentDir)) fs.mkdirSync(documentDir, { recursive: true })
          fs.writeFileSync(documentFull, documentContent, 'utf-8')
          changed.push(documentGit)
        }

        const status = await runGit(repo, ['status', '--porcelain', '-z', '--no-renames', '--', ...changed])
        const dirty = status.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
        if (dirty.length > 0) await commitAndPublish(workspace, dirty, `fs: upload ${imagePath}`)

        return NextResponse.json({
          success: true,
          path: imagePath,
          name: fileName,
          link,
          size: data.length,
          content: documentContent,
          hash: documentContent === null ? null : sha256(documentContent),
        })
      } catch (error) {
        if (tempPath !== undefined) fs.rmSync(tempPath, { force: true })
        await runGit(repo, ['reset', 'HEAD', '--', gitPath]).catch(() => '')
        fs.rmSync(fullPath, { force: true })
        if (documentGit !== undefined) {
          await runGit(repo, ['reset', 'HEAD', '--', documentGit]).catch(() => '')
          await runGit(repo, ['checkout', 'HEAD', '--', documentGit]).catch(() => '')
        }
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
