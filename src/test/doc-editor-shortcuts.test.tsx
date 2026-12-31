import { createElement } from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))
const nav = vi.hoisted(() => ({ pathname: '/docs/research/notes.md' }))

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => router,
}))

const ENCODED = '/api/docs/research/notes.md'

const CSS_FILE = path.join(process.cwd(), 'src/app/globals.css')

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function fetchMock(save: () => Response) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === ENCODED && init?.method === 'POST') return save()
    if (url === ENCODED) return jsonResponse({ content: '# Original', hash: 'abc', title: 'Notes' })
    if (url.startsWith('/api/fs/images')) return jsonResponse({ images: [] })
    if (url.startsWith('/api/leave-tracker/entries')) return jsonResponse({ entry: null })
    throw new Error(`Unexpected fetch to ${url}`)
  })
}

vi.setConfig({ testTimeout: 30000 })

async function renderPage() {
  const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
  render(createElement(DocEditorPage))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy(), { timeout: 5000 })
}

async function findTextarea(): Promise<HTMLTextAreaElement> {
  return (await screen.findByRole('textbox', {}, { timeout: 5000 })) as HTMLTextAreaElement
}

describe('the shortcuts of the document', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    router.back.mockClear()
    router.push.mockClear()
    nav.pathname = '/docs/research/notes.md'
  })

  it('opens the editor with the e key', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })

    const textarea = await findTextarea()
    expect(document.activeElement).toBe(textarea)
  })

  it('types an e into the open editor', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'e' })

    expect(textarea.value).toBe('# Changed')
    expect(screen.queryByRole('textbox')).toBe(textarea)
  })

  it('saves the document with Alt+Enter and inserts no newline', async () => {
    const fetch = fetchMock(() => jsonResponse({ hash: 'def' }))
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })

    expect(fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })).toBe(false)

    await waitFor(() =>
      expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(true)
    )
    expect(textarea.value).toBe('# Changed')
  })

  it('writes the document with the hash of the server', async () => {
    const fetch = fetchMock(() => jsonResponse({ hash: 'def' }))
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })

    await waitFor(() => {
      const post = fetch.mock.calls.find((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')
      expect(post).toBeTruthy()
      const body = JSON.parse(String((post![1] as RequestInit).body))
      expect(body.content).toBe('# Changed')
      expect(body.expectedHash).toBe('abc')
    })
  })

  it('refuses a document that changed in the meantime', async () => {
    vi.stubGlobal(
      'fetch',
      fetchMock(() => jsonResponse({ message: 'Document changed since you started editing' }, 409))
    )
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })

    await waitFor(() =>
      expect(screen.getByText('Document changed since you started editing')).toBeTruthy()
    )
  })

  it('does nothing while a dialog of the view is open', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.click(screen.getByRole('button', { name: /Images/ }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy(), { timeout: 5000 })

    fireEvent.keyDown(document.body, { key: 'e' })

    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('does nothing with Alt+Enter while the editor is closed', async () => {
    const fetch = fetchMock(() => jsonResponse({ hash: 'def' }))
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'Enter', altKey: true })

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(false)
  })

  it('does not save a document that did not change', async () => {
    const fetch = fetchMock(() => jsonResponse({ hash: 'def' }))
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    await findTextarea()

    fireEvent.keyDown(document.body, { key: 'Enter', altKey: true })

    expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(false)
  })

  it('does not save twice while a save runs', async () => {
    const gate = { release: () => {} }
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === ENCODED && init?.method === 'POST') {
        await new Promise<void>((resolve) => {
          gate.release = resolve
        })
        return jsonResponse({ hash: 'def' })
      }
      if (url === ENCODED) return jsonResponse({ content: '# Original', hash: 'abc', title: 'Notes' })
      if (url.startsWith('/api/fs/images')) return jsonResponse({ images: [] })
      if (url.startsWith('/api/leave-tracker/entries')) return jsonResponse({ entry: null })
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })

    await waitFor(() =>
      expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(true)
    )

    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })

    const writes = fetch.mock.calls.filter((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')
    expect(writes.length).toBe(1)
    gate.release()
  })

  it('ignores the shortcut when ctrl or meta is held', async () => {
    const fetch = fetchMock(() => jsonResponse({ hash: 'def' }))
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e', ctrlKey: true })
    fireEvent.keyDown(document.body, { key: 'e', metaKey: true })

    expect(screen.queryByRole('textbox')).toBeNull()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true, ctrlKey: true })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true, metaKey: true })

    expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(false)
  })

  it('shows the shortcut next to the label of the buttons', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    const edit = screen.getByRole('button', { name: 'Edit' })
    expect(edit.querySelector('kbd')?.textContent).toBe('E')

    fireEvent.keyDown(document.body, { key: 'e' })
    const save = await screen.findByRole('button', { name: 'Save' }, { timeout: 5000 })
    expect(save.querySelector('kbd')?.textContent).toBe('Alt+Enter')
  })

  it('closes the editor with the Escape key and shows the saved document again', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })

    fireEvent.keyDown(document.body, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    expect(screen.getByText('Original')).toBeTruthy()
    confirm.mockRestore()
  })

  it('asks before it closes a document with unsaved text', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?')
    expect(screen.queryByRole('textbox')).toBe(textarea)

    confirm.mockReturnValue(true)
    fireEvent.keyDown(document.body, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    confirm.mockRestore()
  })

  it('closes an unchanged document with Escape without a question', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    const confirm = vi.spyOn(window, 'confirm')
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    await findTextarea()

    fireEvent.keyDown(document.body, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    expect(confirm).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('closes the editor with Escape with the cursor in the textarea', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()

    fireEvent.keyDown(textarea, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
  })

  it('does nothing with Escape while a dialog of the view is open', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.click(screen.getByRole('button', { name: /Images/ }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy(), { timeout: 5000 })

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(screen.queryByRole('textbox')).toBe(textarea)
  })

  it('does nothing with Escape while no editor is open', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('does not close the editor with Escape while a save runs', async () => {
    const gate = { release: () => {} }
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === ENCODED && init?.method === 'POST') {
        await new Promise<void>((resolve) => {
          gate.release = resolve
        })
        return jsonResponse({ hash: 'def' })
      }
      if (url === ENCODED) return jsonResponse({ content: '# Original', hash: 'abc', title: 'Notes' })
      if (url.startsWith('/api/fs/images')) return jsonResponse({ images: [] })
      if (url.startsWith('/api/leave-tracker/entries')) return jsonResponse({ entry: null })
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetch)
    await renderPage()

    fireEvent.keyDown(document.body, { key: 'e' })
    const textarea = await findTextarea()
    fireEvent.change(textarea, { target: { value: '# Changed' } })
    fireEvent.keyDown(textarea, { key: 'Enter', altKey: true })

    await waitFor(() =>
      expect(fetch.mock.calls.some((call) => call[1] !== undefined && (call[1] as RequestInit).method === 'POST')).toBe(true)
    )

    fireEvent.keyDown(textarea, { key: 'Escape' })

    expect(screen.queryByRole('textbox')).toBe(textarea)

    gate.release()
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
  })

  it('draws the hint on its own ground and in a readable size', async () => {
    vi.stubGlobal('fetch', fetchMock(() => jsonResponse({ hash: 'def' })))
    await renderPage()

    const hint = screen.getByRole('button', { name: 'Edit' }).querySelector('kbd')
    expect(hint?.className).toBe('shortcut-hint')

    const source = fs.readFileSync(CSS_FILE, 'utf-8')
    const body = /\.shortcut-hint\s*\{([^}]*)\}/.exec(source)?.[1] ?? ''
    expect(body).toContain('background')
    expect(body).toContain('color')
    const size = /font-size:\s*([\d.]+)px/.exec(body)
    expect(Number(size?.[1])).toBeGreaterThanOrEqual(12)
  })
})
