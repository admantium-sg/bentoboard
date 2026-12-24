import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../components/kanban/Board'
import { ContentWidth } from '../components/layout/ContentWidth'
import { isBoardPath } from '../lib/board-width'
import { canScrollLeft, canScrollRight, laneScrollStep } from '../lib/kanban-board'

const navigation = vi.hoisted(() => ({ pathname: '/projects/bentoboard' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}))

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('the width of the board', () => {
  afterEach(cleanup)

  it('knows the board of a project', () => {
    expect(isBoardPath('/projects/bentoboard')).toBe(true)
    expect(isBoardPath('/projects/bentoboard/')).toBe(true)
  })

  it('keeps every other page narrow', () => {
    expect(isBoardPath('/projects/bentoboard/ticket/BENTO-114')).toBe(false)
    expect(isBoardPath('/projects')).toBe(false)
    expect(isBoardPath('/inbox')).toBe(false)
    expect(isBoardPath(null)).toBe(false)
  })

  it('gives the board the whole window', () => {
    const { container } = render(createElement(ContentWidth, null, 'the board'))

    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper.className).toContain('w-full')
    expect(wrapper.className).not.toContain('max-w-5xl')
  })

  it('keeps the narrow width of the other pages', () => {
    navigation.pathname = '/inbox'
    const { container } = render(createElement(ContentWidth, null, 'the inbox'))

    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper.className).toContain('max-w-5xl')
  })
})

describe('the edges of the board', () => {
  it('knows that the board cannot scroll at the left edge', () => {
    expect(canScrollLeft(0)).toBe(false)
    expect(canScrollLeft(1)).toBe(false)
    expect(canScrollLeft(2)).toBe(true)
  })

  it('knows that the board cannot scroll at the right edge', () => {
    expect(canScrollRight(0, 1000, 400)).toBe(true)
    expect(canScrollRight(600, 1000, 400)).toBe(false)
    expect(canScrollRight(0, 400, 400)).toBe(false)
  })

  it('scrolls by about one lane', () => {
    expect(laneScrollStep()).toBeGreaterThan(200)
    expect(laneScrollStep()).toBeLessThan(300)
  })
})

describe('the arrows of the board', () => {
  beforeEach(() => {
    navigation.pathname = '/projects/bentoboard'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ tickets: [] }))
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  /** The size of the scroller of the board — jsdom knows no layout. */
  function stubScroller(width: number, visible: number) {
    const scroller = screen.getByTestId('board-scroller')
    Object.defineProperty(scroller, 'scrollWidth', { value: width, configurable: true })
    Object.defineProperty(scroller, 'clientWidth', { value: visible, configurable: true })
    return scroller
  }

  it('says how many lanes the board has', async () => {
    render(createElement(Board, { project: 'bentoboard' }))

    expect(await screen.findByText('8 lanes')).toBeTruthy()
  })

  it('dims both arrows when the board fits into the window', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('8 lanes')

    const scroller = stubScroller(400, 400)
    fireEvent.scroll(scroller)

    expect(screen.getByRole('button', { name: 'Scroll the board left' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Scroll the board right' }).hasAttribute('disabled')).toBe(true)
  })

  it('dims the left arrow at the left edge of the board', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('8 lanes')

    const scroller = stubScroller(1000, 400)
    fireEvent.scroll(scroller)

    expect(screen.getByRole('button', { name: 'Scroll the board left' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Scroll the board right' }).hasAttribute('disabled')).toBe(false)
  })

  it('scrolls the board by about one lane on a click', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('8 lanes')

    const scroller = stubScroller(1000, 400)
    fireEvent.scroll(scroller)

    fireEvent.click(screen.getByRole('button', { name: 'Scroll the board right' }))

    await waitFor(() => expect(scroller.scrollLeft).toBe(laneScrollStep()))
  })
})
