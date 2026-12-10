import { describe, expect, it } from 'vitest'

import {
  assetsFolderFor,
  imageAnchor,
  imageExtension,
  imageFileName,
  imageLinkFor,
  isImagePath,
  stripImageReferences,
} from '../lib/image-assets'

describe('the images of a document', () => {
  it('live in a folder next to the document', () => {
    expect(assetsFolderFor('notes/todo.md')).toBe('notes/todo.assets')
    expect(assetsFolderFor('todo.md')).toBe('todo.assets')
  })

  it('take only PNG and JPEG', () => {
    expect(imageExtension('photo.PNG')).toBe('.png')
    expect(imageExtension('photo.jpg')).toBe('.jpg')
    expect(imageExtension('photo.jpeg')).toBe('.jpeg')
    expect(imageExtension('movie.gif')).toBeNull()
    expect(imageExtension('notes.txt')).toBeNull()
    expect(isImagePath('a/b.png')).toBe(true)
    expect(isImagePath('a/b.gif')).toBe(false)
  })

  it('keep their name and get a number when it is taken', () => {
    expect(imageFileName('My Photo.png')).toBe('My-Photo.png')
    expect(imageFileName('My Photo.png', ['My-Photo.png'])).toBe('My-Photo-1.png')
    expect(imageFileName('My Photo.png', ['My-Photo.png', 'My-Photo-1.png'])).toBe('My-Photo-2.png')
  })

  it('are linked relative to the document', () => {
    expect(imageLinkFor('notes/todo.md', 'notes/todo.assets/a.png')).toBe('todo.assets/a.png')
  })

  it('are anchored as a markdown image', () => {
    expect(imageAnchor('photo', 'todo.assets/a.png')).toBe('![photo](todo.assets/a.png)')
    expect(imageAnchor('', 'todo.assets/a.png')).toBe('![image](todo.assets/a.png)')
  })
})

describe('the references to an image', () => {
  const document = [
    '# The note',
    '',
    '![A photo](todo.assets/a.png)',
    '![Another one](todo.assets/a.png "with a title")',
    'A [link to the photo](todo.assets/a.png).',
    '![Other](todo.assets/b.png)',
    '',
    '[a]: todo.assets/a.png',
    '',
  ].join('\n')

  it('are all removed when the image is deleted', () => {
    const stripped = stripImageReferences(document, 'notes/todo.assets/a.png')
    expect(stripped).not.toContain('todo.assets/a.png')
    expect(stripped).toContain('![Other](todo.assets/b.png)')
    expect(stripped).toContain('# The note')
  })

  it('leave the other images alone', () => {
    const stripped = stripImageReferences(document, 'notes/todo.assets/b.png')
    expect(stripped).toContain('todo.assets/a.png')
    expect(stripped).not.toContain('todo.assets/b.png')
  })
})
