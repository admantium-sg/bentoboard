import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

/** A file of the picker, without the bytes of a real image. */
function pickedFile(name: string): File {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
  return { name, arrayBuffer: async () => bytes.buffer } as unknown as File
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  // The spy of the confirmation belongs to its test: the next one counts its
  // own calls.
  vi.restoreAllMocks()
})

interface StubOptions {
  images?: Array<{ path: string; name: string; size: number }>
  /** The answer of the upload — the test can hold it back. */
  upload?: () => Promise<Response>
  /** The document of the editor — the default carries no task. */
  doc?: string
}

/** The answer of an upload that wrote the document on the server. */
function persistedUploadResponse(content: string): Response {
  return jsonResponse({
    success: true,
    path: IMAGE_PATH,
    name: 'photo.png',
    link: 'BENTO-063-note.assets/photo.png',
    content,
    hash: 'written-hash',
  })
}

function stubFetch(options: StubOptions = {}) {
  const calls: Array<{ url: string; method: string; body: unknown }> = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : null
    calls.push({ url, method, body })

    if (url.startsWith('/api/docs/')) {
      return jsonResponse({ content: options.doc ?? '# BENTO-063\n', hash: 'abc', title: 'BENTO-063' })
    }
    if (url.startsWith('/api/fs/images?')) {
      return jsonResponse({ images: options.images ?? [] })
    }
    if (url === '/api/fs/images' && method === 'POST') {
      if (options.upload) return options.upload()
      return jsonResponse({
        success: true,
        path: IMAGE_PATH,
        name: 'photo.png',
        link: 'BENTO-063-note.assets/photo.png',
      })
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
  const view = render(<DocEditorPage />)
  // The file input of the picker — the app had none before this ticket.
  await screen.findByRole('button', { name: /Images \(/ })
  const input = view.container.querySelector('input[type="file"]')
  return { ...view, input: input as HTMLInputElement }
}

describe('the document viewer: the upload of an image', () => {
  it('stores an image that the user picks with the button', async () => {
    const calls = stubFetch()
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    const post = calls.find((call) => call.url === '/api/fs/images' && call.method === 'POST')
    expect(post).toBeTruthy()
    expect((post?.body as { document: string }).document).toBe(DOC_PATH)
    expect((post?.body as { name: string }).name).toBe('photo.png')
  })

  it('stores an image that is dropped on the page', async () => {
    const calls = stubFetch()
    const { container } = await openEditor()

    const page = container.firstChild as HTMLElement
    fireEvent.drop(page, { dataTransfer: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    const post = calls.find((call) => call.url === '/api/fs/images' && call.method === 'POST')
    expect(post).toBeTruthy()
    expect((post?.body as { name: string }).name).toBe('photo.png')
  })

  it('shows that the upload runs and what was stored', async () => {
    let release: (response: Response) => void = () => {}
    const pending = new Promise<Response>((resolve) => {
      release = resolve
    })
    stubFetch({ upload: () => pending })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('Storing photo.png… (1 of 1)')).toBeTruthy()
    })

    release(
      jsonResponse({
        success: true,
        path: IMAGE_PATH,
        name: 'photo.png',
        link: 'BENTO-063-note.assets/photo.png',
      })
    )

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })
  })

  it('shows the anchor of the image in the text of the document', async () => {
    stubFetch()
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    const textarea = await screen.findByRole('textbox')
    await waitFor(() => {
      expect((textarea as HTMLTextAreaElement).value).toContain('![photo](BENTO-063-note.assets/photo.png)')
    })
  })

  it('writes the document with the anchor in the same write as the picture', async () => {
    const calls = stubFetch()
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    const post = calls.find((call) => call.url === '/api/fs/images' && call.method === 'POST')
    const write = (post?.body as { write: { before: string; after: string; alt: string; expectedHash?: string } }).write
    expect(write.alt).toBe('photo')
    expect(write.before).toContain('# BENTO-063')
    expect(write.after).toBe('')
    expect(write.expectedHash).toBe('abc')
    // The document is written by the upload: the user does not save it a second time.
    expect(calls.filter((call) => call.url.startsWith('/api/docs/') && call.method === 'POST')).toEqual([])
  })

  it('keeps the Save usable after an upload of the picker', async () => {
    stubFetch()
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    // The Save button does not wait for a change of the user.
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
    expect(save.disabled).toBe(false)
  })

  it('keeps the Save usable after a dropped image', async () => {
    stubFetch()
    const { container } = await openEditor()

    const page = container.firstChild as HTMLElement
    fireEvent.drop(page, { dataTransfer: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
    expect(save.disabled).toBe(false)
  })

  it('saves the document with the anchor once after the upload', async () => {
    const calls = stubFetch()
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      const post = calls.find((call) => call.url.startsWith('/api/docs/') && call.method === 'POST')
      expect(post).toBeTruthy()
    })

    const post = calls.find((call) => call.url.startsWith('/api/docs/') && call.method === 'POST')
    const body = post?.body as { content: string; expectedHash: string }
    expect(body.content).toBe('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
    // The anchor is in the document once.
    expect(body.content.match(/!\[photo\]/g)).toHaveLength(1)
    expect(body.expectedHash).toBe('abc')
  })

  it('keeps the Save usable after an upload that wrote the document', async () => {
    const calls = stubFetch({
      upload: () =>
        Promise.resolve(
          persistedUploadResponse('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
    expect(save.disabled).toBe(false)

    fireEvent.click(save)

    await waitFor(() => {
      const post = calls.find((call) => call.url.startsWith('/api/docs/') && call.method === 'POST')
      expect(post).toBeTruthy()
    })

    const post = calls.find((call) => call.url.startsWith('/api/docs/') && call.method === 'POST')
    const body = post?.body as { content: string; expectedHash: string }
    expect(body.content).toBe('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
    expect(body.content.match(/!\[photo\]/g)).toHaveLength(1)
    // The hash of the written document is the one that the save expects.
    expect(body.expectedHash).toBe('written-hash')
  })

  it('keeps the change of an upload without a content saveable', async () => {
    stubFetch({
      // The answer of the server carries neither the content nor the hash of the
      // document: the write of the document did not happen.
      upload: () =>
        Promise.resolve(
          jsonResponse({
            success: true,
            path: IMAGE_PATH,
            name: 'photo.png',
            link: 'BENTO-063-note.assets/photo.png',
          })
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    const textarea = await screen.findByRole('textbox')
    expect((textarea as HTMLTextAreaElement).value).toContain('![photo](BENTO-063-note.assets/photo.png)')
    // The change is not saved: the Save button stays usable.
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
    expect(save.disabled).toBe(false)
  })

  it('keeps the Save disabled while the document is unchanged', async () => {
    stubFetch()
    await openEditor()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    const save = await screen.findByRole('button', { name: 'Save' })
    expect((save as HTMLButtonElement).disabled).toBe(true)
  })

  it('asks no confirmation after an upload that wrote the document', async () => {
    stubFetch({
      upload: () =>
        Promise.resolve(
          persistedUploadResponse('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    // The document is written: the editor holds no unsaved change.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: /Back to/ }))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('warns of the unsaved changes of an upload that wrote no document', async () => {
    stubFetch({
      // The answer of the server carries no content: the document was not written.
      upload: () =>
        Promise.resolve(
          jsonResponse({
            success: true,
            path: IMAGE_PATH,
            name: 'photo.png',
            link: 'BENTO-063-note.assets/photo.png',
          })
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    // The anchor is in the editor and not in the repository: it is unsaved.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: /Back to/ }))
    expect(confirm).toHaveBeenCalled()
  })

  it('names the unsaved changes in the delete dialog only when there are some', async () => {
    stubFetch({
      upload: () =>
        Promise.resolve(
          persistedUploadResponse('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText('The unsaved changes are lost with the file.')).toBeNull()
  })

  it('asks no confirmation after the save of an uploaded document', async () => {
    stubFetch({
      upload: () =>
        Promise.resolve(
          persistedUploadResponse('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    })

    // The document is written: the editor holds no unsaved change.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: /Back to/ }))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('asks no confirmation after the cancel of an uploaded document', async () => {
    stubFetch({
      upload: () =>
        Promise.resolve(
          persistedUploadResponse('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: /Back to/ }))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('asks no confirmation after the mark done of an uploaded document', async () => {
    stubFetch({
      upload: () =>
        Promise.resolve(
          persistedUploadResponse('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Mark Done' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
    })

    // The document is written: the editor holds no unsaved change.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: /Back to/ }))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('asks no confirmation after the delete of an image of an uploaded document', async () => {
    stubFetch({
      images: [{ path: IMAGE_PATH, name: 'photo.png', size: 10 }],
      upload: () =>
        Promise.resolve(
          persistedUploadResponse('# BENTO-063\n![photo](BENTO-063-note.assets/photo.png)')
        ),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('1 image stored')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Images \(/ }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo.png' }))

    // The delete wrote the document without the anchor.
    await waitFor(() => {
      const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
      expect(textarea.value).toBe('# BENTO-063\n')
    })

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: /Back to/ }))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('names the file that is not an image and stores nothing', async () => {
    const calls = stubFetch()
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('movie.gif')] } })

    await waitFor(() => {
      expect(screen.getByText('Only PNG and JPEG images are supported: movie.gif')).toBeTruthy()
    })
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('shows the error of a refused upload and changes nothing', async () => {
    stubFetch({
      upload: () => Promise.resolve(jsonResponse({ error: 'Image too large' }, 400)),
    })
    const { input } = await openEditor()

    fireEvent.change(input, { target: { files: [pickedFile('photo.png')] } })

    await waitFor(() => {
      expect(screen.getByText('Image too large')).toBeTruthy()
    })
    expect(screen.queryByText('1 image stored')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('lists the attachments of the document in a dialog', async () => {
    const calls = stubFetch({ images: [{ path: IMAGE_PATH, name: 'photo.png', size: 4 }] })
    await openEditor()

    fireEvent.click(screen.getByRole('button', { name: /Images \(1\)/ }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByAltText('photo.png')).toBeTruthy()
    expect(within(dialog).getByText('photo.png')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo.png' }))

    await waitFor(() => {
      const call = calls.find((entry) => entry.method === 'DELETE')
      expect(call).toBeTruthy()
      expect((call?.body as { image: string }).image).toBe(IMAGE_PATH)
    })
  })
})
