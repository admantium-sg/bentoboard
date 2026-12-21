import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MarkdownView } from '../components/markdown/MarkdownView'
import { imageSource, resolveImagePath } from '../lib/image-links'

afterEach(() => {
  cleanup()
})

const DOC_PATH = 'bentoboard/inbox/note.md'

describe('the resolver of an image link', () => {
  it('resolves a relative link against the folder of the document', () => {
    expect(resolveImagePath('note.assets/photo.png', DOC_PATH)).toBe(
      'bentoboard/inbox/note.assets/photo.png'
    )
    expect(resolveImagePath('./photo.png', DOC_PATH)).toBe('bentoboard/inbox/photo.png')
    expect(resolveImagePath('../projects/board.md', DOC_PATH)).toBe('bentoboard/projects/board.md')
  })

  it('refuses a link that leaves the workspace of the document', () => {
    expect(resolveImagePath('../../etc/passwd', DOC_PATH)).toBeNull()
    expect(resolveImagePath('../../../etc/passwd', DOC_PATH)).toBeNull()
    expect(resolveImagePath('../outside/photo.png', 'bentoboard/note.md')).toBeNull()
  })

  it('keeps a link with a scheme and an absolute path as it is', () => {
    expect(imageSource('https://example.de/photo.png', DOC_PATH)).toBe('https://example.de/photo.png')
    expect(imageSource('http://example.de/photo.png', DOC_PATH)).toBe('http://example.de/photo.png')
    expect(imageSource('/photo.png', DOC_PATH)).toBe('/photo.png')
    expect(imageSource('data:image/png;base64,AAAA', DOC_PATH)).toBe('data:image/png;base64,AAAA')
  })

  it('points a relative link at the raw route of the repository', () => {
    expect(imageSource('note.assets/photo.png', DOC_PATH)).toBe(
      '/api/fs/raw?path=bentoboard%2Finbox%2Fnote.assets%2Fphoto.png'
    )
  })

  it('refuses a relative link that points out of the workspace', () => {
    expect(imageSource('../../etc/passwd', DOC_PATH)).toBeNull()
  })
})

describe('the markdown view: the pictures of a document', () => {
  it('shows a relative link as the raw route of the file', () => {
    const content = '![A picture](note.assets/photo.png)\n'
    const { container } = render(<MarkdownView content={content} documentPath={DOC_PATH} />)

    const image = container.querySelector('img')
    expect(image).toBeTruthy()
    expect(image?.getAttribute('src')).toBe('/api/fs/raw?path=bentoboard%2Finbox%2Fnote.assets%2Fphoto.png')
    expect(image?.getAttribute('alt')).toBe('A picture')
  })

  it('keeps a picture of the web untouched', () => {
    const content = '![A picture](https://example.de/photo.png)\n'
    const { container } = render(<MarkdownView content={content} documentPath={DOC_PATH} />)

    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://example.de/photo.png')
  })

  it('shows the alt text of a link that points out of the workspace', () => {
    const content = '![A picture](../../etc/passwd)\n'
    const { container } = render(<MarkdownView content={content} documentPath={DOC_PATH} />)

    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('A picture')).toBeTruthy()
  })

  it('shows the alt text of a picture that is not there', () => {
    const content = '![A picture](note.assets/photo.png)\n'
    const { container } = render(<MarkdownView content={content} documentPath={DOC_PATH} />)

    const image = container.querySelector('img')
    expect(image).toBeTruthy()
    fireEvent.error(image as HTMLImageElement)

    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('A picture')).toBeTruthy()
  })
})
