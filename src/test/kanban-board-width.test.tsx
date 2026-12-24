import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../components/kanban/Board'
import { ContentWidth } from '../components/layout/ContentWidth'
import { isBoardPath } from '../lib/board-width'
import { canScrollLeft, canScrollRight, laneScrollStep, lanesThatFit } from '../lib/kanban-board'
import { useBentoStore } from '../lib/store'
import { PHASES } from '../lib/phases'
import type { KanbanTicket } from '../lib/types'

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

/** A card in the last lane of the board. */
function ticket(overrides: Partial<KanbanTicket> = {}): KanbanTicket {
  return {
    id: 'BENTO-999',
    project: 'bentoboard',
    acronym: 'BENTO',
    number: 999,
    title: 'The card in the last lane',
    description: '',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    priority: 'medium',
    metadata: {},
    phase: 'done',
    phaseHistory: [],
    attempts: [],
    filePath: '/bentoboard/BENTO-999-a-card.md',
    modifiedAt: '2026-12-24T07:00:00Z',
    ...overrides,
  }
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

  it('shows six of the eight lanes on a window of 1920 pixels', () => {
    // The sidebar of the menu is open (256 pixels).
    expect(lanesThatFit(1920, 256)).toBeGreaterThanOrEqual(6)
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

  it('drags a card into a lane that was scrolled to', async () => {
    const fetchMock = vi.fn<(url: string | URL, init?: RequestInit) => Promise<Response>>(
      async (url) => {
        if (String(url).includes('/api/kanban/tickets')) {
          return jsonResponse({ tickets: [ticket({ phase: 'to-do' })] })
        }
        return jsonResponse({ ok: true })
      }
    )
    vi.stubGlobal('fetch', fetchMock)

    // The lanes have a place in the window: the last lane is far to the right.
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      const lane = this.closest?.('[data-lane]')?.getAttribute('data-lane')
      if (lane) {
        const left = PHASES.indexOf(lane as (typeof PHASES)[number]) * 300
        return {
          left,
          right: left + 220,
          top: 0,
          bottom: 600,
          width: 220,
          height: 600,
          x: left,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect
      }
      return originalRect.call(this)
    }

    try {
      render(createElement(Board, { project: 'bentoboard' }))
      await screen.findByText('The card in the last lane')

      const scroller = stubScroller(1000, 400)

      // The user scrolls to the right: the lane of the card is out of view.
      scroller.scrollLeft = 600
      fireEvent.scroll(scroller)

      const handle = document.querySelector('[aria-roledescription="draggable"]') as HTMLElement
      expect(handle).toBeTruthy()
      expect(handle.getAttribute('title')).toBe('Drag to move')

      // The drag of the card into the last lane, which is out of view.
      fireEvent.pointerDown(handle, {
        clientX: 20,
        clientY: 20,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
      fireEvent.pointerMove(handle, {
        clientX: 2200,
        clientY: 300,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
      fireEvent.pointerUp(handle, {
        clientX: 2200,
        clientY: 300,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })

      // The board writes the new lane of the card.
      await waitFor(() => {
        const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/phase'))
        expect(call).toBeTruthy()
        expect(String(call?.[1]?.body)).toContain('"phase":"done"')
      })
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })
})

describe('the position of the board', () => {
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
    useBentoStore.setState({ tickets: {} })
  })

  it('keeps the lane the user was looking at when the tickets are refreshed', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('8 lanes')

    const scroller = screen.getByTestId('board-scroller')
    Object.defineProperty(scroller, 'scrollWidth', { value: 1000, configurable: true })
    Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true })

    // A host that scrolls smoothly: the position arrives later, the element
    // holds the old one until then.
    const asked: number[] = []
    scroller.scrollTo = vi.fn((options: ScrollToOptions) => {
      asked.push(options.left as number)
    }) as unknown as typeof scroller.scrollTo

    // The user scrolls to the third lane.
    scroller.scrollLeft = 500
    fireEvent.scroll(scroller)

    // The content of the board is replaced: the scroller is at the left edge.
    scroller.scrollLeft = 0

    // The tickets are refreshed.
    await act(async () => {
      useBentoStore.setState({ tickets: { 'BENTO-999': ticket({ phase: 'to-do' }) } })
    })
    await act(async () => {
      useBentoStore.setState({ tickets: { 'BENTO-999': ticket({ phase: 'in-progress' }) } })
    })

    // The board asks for the lane it remembers, on every refresh.
    expect(asked.length).toBeGreaterThanOrEqual(2)
    expect(asked.every((position) => position === 500)).toBe(true)
  })
})
