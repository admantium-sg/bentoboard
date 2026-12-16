import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/docs/skills/note.md',
  useRouter: () => router,
}))

const ENCODED = '/api/docs/skills/note.md'

const CONTENT = [
  '---',
  'name: note',
  '---',
  '',
  '# Note',
  '',
  '- [ ] write the report',
  '- [x] read the report',
  '',
  'The text after the list.',
  '',
].join('\n')

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/** The calls of the fetch mock. */
interface Call {
  url: string
  method: string
  body: string | undefined
}

/**
 * The mock of the fetch of the document editor.
 *
 * `status` is the status of the write of the document — 409 is the conflict of
 * a file that changed in the meantime.
 */
function stubFetch(status = 200) {
  const calls: Call[] = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined })

    if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
    if (url.startsWith('/api/fs/images')) return jsonResponse({ images: [] })
    if (url === ENCODED) {
      if (method === 'POST') {
        if (status === 409) {
          return jsonResponse(
            { error: 'Conflict detected', message: 'File has been modified since you started editing' },
            409
          )
        }
        return jsonResponse({ success: true, hash: 'new-hash', title: 'note' })
      }
      return jsonResponse({ content: CONTENT, hash: 'old-hash', title: 'note' })
    }
    throw new Error(`Unexpected fetch to ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)

  return calls
}

/** The body of the write of the document. */
function writtenContent(calls: Call[]): string {
  const write = calls.find((call) => call.url === ENCODED && call.method === 'POST')
  expect(write).toBeTruthy()
  return JSON.parse(write!.body!).content as string
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the task list of a document', () => {
  it('shows a checkbox that can be clicked', async () => {
    stubFetch()
    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    const boxes = await screen.findAllByRole('checkbox')
    expect(boxes).toHaveLength(2)
    expect((boxes[0] as HTMLInputElement).checked).toBe(false)
    expect((boxes[1] as HTMLInputElement).checked).toBe(true)
  })

  it('writes the toggled line and leaves the rest of the file alone', async () => {
    const calls = stubFetch()
    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    const boxes = await screen.findAllByRole('checkbox')
    fireEvent.click(boxes[0])

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true))

    const written = writtenContent(calls)
    const before = CONTENT.split('\n')
    const after = written.split('\n')

    // the clicked line is the one that changed
    expect(after[6]).toBe('- [x] write the report')
    // every other line is byte for byte the same
    expect(after.length).toBe(before.length)
    before.forEach((line, index) => {
      if (index === 6) return
      expect(after[index]).toBe(line)
    })
  })

  it('opens a done task again', async () => {
    const calls = stubFetch()
    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    const boxes = await screen.findAllByRole('checkbox')
    fireEvent.click(boxes[1])

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true))

    expect(writtenContent(calls).split('\n')[7]).toBe('- [ ] read the report')
  })

  it('shows the conflict and loads the file again instead of writing over it', async () => {
    const calls = stubFetch(409)
    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    const boxes = await screen.findAllByRole('checkbox')
    fireEvent.click(boxes[0])

    await waitFor(() => {
      expect(screen.getByText('File has been modified since you started editing')).toBeTruthy()
    })

    // the document is loaded again — the file in the repository wins
    await waitFor(() => {
      const loads = calls.filter((call) => call.url === ENCODED && call.method === 'GET')
      expect(loads.length).toBeGreaterThan(1)
    })
  })

  it('shows the state of the task after the write', async () => {
    stubFetch()
    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    const boxes = await screen.findAllByRole('checkbox')
    fireEvent.click(boxes[0])

    await waitFor(() => {
      const rendered = screen.getAllByRole('checkbox')
      expect((rendered[0] as HTMLInputElement).checked).toBe(true)
    })
  })

  it('keeps the editor in the same state as the view', async () => {
    stubFetch()
    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    const boxes = await screen.findAllByRole('checkbox')
    fireEvent.click(boxes[0])

    await waitFor(() => {
      const rendered = screen.getAllByRole('checkbox')
      expect((rendered[0] as HTMLInputElement).checked).toBe(true)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    const editor = screen.getByRole('textbox') as HTMLTextAreaElement
    await waitFor(() => expect(editor.value).toContain('- [x] write the report'))
  })
})
