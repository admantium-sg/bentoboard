import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AttachmentThumbnail } from '../components/files/AttachmentThumbnail'

afterEach(() => {
  cleanup()
})

describe('the thumbnail of an attachment', () => {
  it('shows the picture while it can be read', () => {
    const { container } = render(<AttachmentThumbnail path="note.assets/photo.png" name="photo.png" />)

    const image = container.querySelector('img')
    expect(image?.getAttribute('src')).toBe('/api/fs/raw?path=note.assets%2Fphoto.png')
    expect(image?.getAttribute('alt')).toBe('photo.png')
  })

  it('shows the name and the reason when the picture cannot be read', () => {
    const { container } = render(<AttachmentThumbnail path="note.assets/photo.png" name="photo.png" />)

    fireEvent.error(container.querySelector('img') as HTMLImageElement)

    // The box keeps its size: the row does not become a column of wrapped text.
    const box = container.firstElementChild as HTMLElement
    expect(box.className).toContain('h-12')
    expect(box.className).toContain('w-12')
    expect(box.className).toContain('shrink-0')
    expect(box.getAttribute('title')).toBe('The picture cannot be read: photo.png')
    expect(screen.getByText('photo.png')).toBeTruthy()
    expect(screen.getByText('no image')).toBeTruthy()
  })
})
