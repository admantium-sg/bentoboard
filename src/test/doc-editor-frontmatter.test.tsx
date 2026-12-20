import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/docs/skills/code-brainstorm/SKILL.md',
  useRouter: () => router,
}))

const ENCODED = '/api/docs/skills/code-brainstorm/SKILL.md'

const CONTENT = [
  '---',
  'name: code-brainstorm',
  'description: Brainstorm new features for git projects.',
  '---',
  '',
  '# Git Project Feature Brainstorming',
  '',
  'The body.',
  '',
].join('\n')

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the document editor with frontmatter', () => {
  it('shows the frontmatter as fields and the body below the fence', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
      if (url.startsWith('/api/fs/images')) return jsonResponse({ images: [] })
      if (url === ENCODED) return jsonResponse({ content: CONTENT, hash: 'abc', title: 'code-brainstorm' })
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    const { container } = render(<DocEditorPage />)

    await waitFor(() => expect(screen.getByText('code-brainstorm')).toBeTruthy())

    // the fields are a list, the delimiters are not rules
    expect(container.querySelector('.frontmatter-list')).toBeTruthy()
    expect(container.querySelectorAll('hr')).toHaveLength(0)

    // the body is still there
    expect(screen.getByText('Git Project Feature Brainstorming')).toBeTruthy()
  })

  it('keeps the frontmatter in the editor and saves it unchanged', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('/api/leave-tracker/entries?')) return jsonResponse({ entry: null })
      if (url.startsWith('/api/fs/images')) return jsonResponse({ images: [] })
      if (url === ENCODED) {
        if (init?.method === 'POST') return jsonResponse({ success: true, hash: 'def', title: 'code-brainstorm' })
        return jsonResponse({ content: CONTENT, hash: 'abc', title: 'code-brainstorm' })
      }
      throw new Error(`Unexpected fetch to ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { default: DocEditorPage } = await import('../app/(app)/docs/[...path]/page')
    render(<DocEditorPage />)

    await waitFor(() => expect(screen.getByText('code-brainstorm')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    const editor = screen.getByRole('textbox') as HTMLTextAreaElement
    await waitFor(() => expect(editor.value).toContain('name: code-brainstorm'))
    // the editor holds the file as it is, frontmatter included
    expect(editor.value).toBe(CONTENT)

    // a change that touches the body still saves the frontmatter
    fireEvent.change(editor, { target: { value: CONTENT.replace('The body.', 'The new body.') } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      const save = fetchMock.mock.calls.find(
        (call) => String(call[0]) === ENCODED && (call[1] as RequestInit | undefined)?.method === 'POST',
      )
      expect(save).toBeTruthy()
      const body = JSON.parse(String((save?.[1] as RequestInit).body)) as { content: string }
      expect(body.content).toBe(CONTENT.replace('The body.', 'The new body.'))
      expect(body.content.startsWith('---\nname: code-brainstorm')).toBe(true)
    })
  })
})
