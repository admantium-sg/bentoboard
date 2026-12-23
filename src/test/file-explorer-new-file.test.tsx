import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/file-explorer/bentoboard',
  useRouter: () => ({ push: vi.fn() }),
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the file explorer: the new file dialog', () => {
  it('takes the attachments of the new file', async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null })
      if (url === '/api/fs/images') {
        return new Response(
          JSON.stringify({
            success: true,
            path: 'bentoboard/note.assets/photo.png',
            name: 'photo.png',
            link: 'note.assets/photo.png',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (method === 'POST') {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ entries: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }))

    const { default: FileExplorerPage } = await import('../app/(app)/file-explorer/[...path]/page')
    render(createElement(FileExplorerPage))

    fireEvent.click(await screen.findByRole('button', { name: /New File/ }))
    const dialog = await screen.findByRole('dialog')

    const input = within(dialog).getByLabelText('Add image')
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'photo.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })
    expect(within(dialog).getByText('photo.png')).toBeTruthy()

    fireEvent.change(within(dialog).getByPlaceholderText('my-file'), { target: { value: 'note' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      const post = calls.find((call) => call.url === '/api/fs/images' && call.method === 'POST')
      expect(post).toBeTruthy()
      expect((post?.body as { document: string }).document).toBe('bentoboard/note.md')
      expect((post?.body as { name: string }).name).toBe('photo.png')
      // The document goes into the file with the anchor of the picture.
      const write = (post?.body as { write: { before: string; after: string; alt: string } }).write
      expect(write.before).toBe('# note\n\n')
      expect(write.after).toBe('')
      expect(write.alt).toBe('photo')
    })
  })
})
