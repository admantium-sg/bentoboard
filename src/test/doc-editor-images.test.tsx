import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/docs/projects/bentoboard/backlog/BENTO-063-note.md',
  useRouter: () => router,
}))

const DOC_PATH = 'projects/bentoboard/backlog/BENTO-063-note.md'
const IMAGE_PATH = 'projects/bentoboard/backlog/BENTO-063-note.assets/photo.png'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/** A file of the drop, without the bytes of a real image. */
function droppedFile(name: string): File {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
  return { name, arrayBuffer: async () => bytes.buffer } as unknown as File
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function stubFetch(options: { images?: Array<{ path: string; name: string; size: number }> } = {}) {
  const calls: Array<{ url: string; method: string; body: unknown }> = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : null
    calls.push({ url, method, body })

    if (url.startsWith('/api/docs/')) {
      return jsonResponse({ content: '# BENTO-063\n', hash: 'abc', title: 'BENTO-063' })
    }
    if (url.startsWith('/api/fs/images?')) {
      return jsonResponse({ images: options.images ?? [] })
    }
    if (url === '/api/fs/images' && method === 'POST') {
      return jsonResponse({ success: true, path: IMAGE_PATH, name: 'photo.png', link: 'BENTO-063-note.assets/photo.png' })
    }
    if (url === '/api/fs/images' && method === 'DELETE') {
      return jsonResponse({ success: true, path: IMAGE_PATH, content: '# BENTO-063\n', hash: 'def' })
    }
    return jsonResponse({})
  })

  vi.stubGlobal('fetch', fetchMock)
  return calls
}

async function openEditor() {
  const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
  render(<DocEditorPage />)
  const edit = await screen.findByRole('button', { name: 'Edit' })
  fireEvent.click(edit)
  return screen.findByRole('textbox')
}

describe('the document viewer: images', () => {
  it('stores a dropped image and inserts the anchor', async () => {
    const calls = stubFetch()
    const textarea = await openEditor()

    fireEvent.drop(textarea, { dataTransfer: { files: [droppedFile('photo.png')] } })

    await waitFor(() => {
      expect((textarea as HTMLTextAreaElement).value).toContain('![photo](BENTO-063-note.assets/photo.png)')
    })

    const post = calls.find((call) => call.url === '/api/fs/images' && call.method === 'POST')
    expect(post).toBeTruthy()
    expect((post?.body as { document: string; name: string }).document).toBe(DOC_PATH)
    expect((post?.body as { name: string }).name).toBe('photo.png')
  })

  it('refuses a file that is not an image and writes nothing', async () => {
    const calls = stubFetch()
    const textarea = await openEditor()

    fireEvent.drop(textarea, { dataTransfer: { files: [droppedFile('movie.gif')] } })

    await waitFor(() => {
      expect(screen.getByText('Only PNG and JPEG images are supported: movie.gif')).toBeTruthy()
    })
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('lists the images of the document and deletes one with its references', async () => {
    const calls = stubFetch({ images: [{ path: IMAGE_PATH, name: 'photo.png', size: 4 }] })
    await openEditor()

    const image = await screen.findByAltText('photo.png')
    expect(image).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Delete photo.png' }))

    await waitFor(() => {
      const call = calls.find((entry) => entry.method === 'DELETE')
      expect(call).toBeTruthy()
      expect((call?.body as { image: string }).image).toBe(IMAGE_PATH)
      expect((call?.body as { document: string }).document).toBe(DOC_PATH)
    })
  })
})
