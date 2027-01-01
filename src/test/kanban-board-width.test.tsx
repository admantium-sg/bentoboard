import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../components/kanban/Board'
import { ContentWidth } from '../components/layout/ContentWidth'
import { isBoardPath } from '../lib/board-width'
import { canScrollLeft, canScrollRight, laneScrollStep, lanesThatFit, LANE_FOLDED_WIDTH, LANE_GAP, LANE_MIN_WIDTH, LANE_WIDTH } from '../lib/kanban-board'
import { useBentoStore } from '../lib/store'
import { PHASES } from '../lib/phases'
import { PHASE_CONFIG } from '../lib/kanban-phase-config'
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
    expect(laneScrollStep()).toBeGreaterThan(300)
    expect(laneScrollStep()).toBeLessThan(400)
  })

  it('gives a lane a width of its own', () => {
    expect(LANE_WIDTH).toBe(330)
    expect(LANE_MIN_WIDTH).toBe(290)
  })

  it('shows four of the eight lanes on a window of 1920 pixels', () => {
    expect(lanesThatFit(1920, 256)).toBe(4)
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

      scroller.scrollLeft = 600
      fireEvent.scroll(scroller)

      const handle = document.querySelector('[aria-roledescription="draggable"]') as HTMLElement
      expect(handle).toBeTruthy()
      expect(handle.getAttribute('title')).toBe('Drag to move')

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

describe('the fold of a lane', () => {
  beforeEach(() => {
    navigation.pathname = '/projects/bentoboard'
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url).includes('/api/kanban/tickets')) {
          return jsonResponse({ tickets: [ticket({ phase: 'to-do' })] })
        }
        return jsonResponse({ ok: true })
      })
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useBentoStore.setState({ tickets: {} })
  })

  it('folds a lane into a bar and unfolds it again', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('The card in the last lane')

    fireEvent.click(screen.getByRole('button', { name: /^Fold the lane To Do/ }))

    const bar = screen.getByRole('button', { name: /^Unfold the lane To Do/ })
    expect(bar).toBeTruthy()
    expect(screen.queryByText('The card in the last lane')).toBeNull()

    expect(bar.style.width).toBe(`${LANE_FOLDED_WIDTH}px`)
    expect(bar.textContent).toContain('To Do')
    expect(bar.textContent).toContain('1')

    const probe = document.createElement('span')
    probe.style.border = `1px solid ${PHASE_CONFIG['to-do'].color}88`
    expect(bar.style.border).toBe(probe.style.border)
    const label = bar.querySelector('span') as HTMLElement
    expect(label.style.color).toBe('var(--text-primary)')

    fireEvent.click(screen.getByRole('button', { name: /^Unfold the lane To Do/ }))
    expect(await screen.findByText('The card in the last lane')).toBeTruthy()
  })

  it('keeps the fold of one lane out of the other lanes', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('The card in the last lane')

    fireEvent.click(screen.getByRole('button', { name: /^Fold the lane To Do/ }))

    expect(screen.getByRole('button', { name: /^Fold the lane Done/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Unfold the lane To Do/ })).toBeTruthy()
  })

  it('fits the eight folded lanes into a window of 1920 pixels', () => {
    expect(PHASES.length * (LANE_FOLDED_WIDTH + LANE_GAP)).toBeLessThan(1920 - 256)
  })

  it('scrolls by a lane when the first lane is folded', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('The card in the last lane')

    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      const lane = this.closest?.('[data-lane]')
      if (lane) {
        const width = lane.getAttribute('data-folded') ? LANE_FOLDED_WIDTH : 330
        return {
          left: 0,
          right: width,
          top: 0,
          bottom: 600,
          width,
          height: 600,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect
      }
      return originalRect.call(this)
    }

    try {
      const scroller = screen.getByTestId('board-scroller')
      Object.defineProperty(scroller, 'scrollWidth', { value: 3000, configurable: true })
      Object.defineProperty(scroller, 'clientWidth', { value: 1600, configurable: true })

      fireEvent.click(screen.getByRole('button', { name: /^Fold the lane Backlog/ }))
      fireEvent.scroll(scroller)
      fireEvent.click(screen.getByRole('button', { name: 'Scroll the board right' }))

      await waitFor(() => expect(scroller.scrollLeft).toBe(laneScrollStep()))
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })

  it('dims the right arrow when the board fits into the window after a fold', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('The card in the last lane')

    const scroller = screen.getByTestId('board-scroller')
    Object.defineProperty(scroller, 'scrollWidth', {
      get: () => (document.querySelectorAll('[data-folded="true"]').length > 0 ? 400 : 3000),
      configurable: true,
    })
    Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true })

    fireEvent.scroll(scroller)
    expect(screen.getByRole('button', { name: 'Scroll the board right' }).hasAttribute('disabled')).toBe(false)

    for (const phase of PHASES) {
      fireEvent.click(
        screen.getByRole('button', { name: new RegExp(`^Fold the lane ${PHASE_CONFIG[phase].label}`) })
      )
    }

    await waitFor(() => {
      const arrow = screen.getByRole('button', { name: 'Scroll the board right' })
      expect(arrow.hasAttribute('disabled')).toBe(true)
      expect(arrow.className).toContain('disabled:opacity-40')
    })
  })

  it('scrolls by the width of an open lane when every lane is folded', async () => {
    render(createElement(Board, { project: 'bentoboard' }))
    await screen.findByText('The card in the last lane')

    const scroller = screen.getByTestId('board-scroller')
    Object.defineProperty(scroller, 'scrollWidth', { value: 3000, configurable: true })
    Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true })

    for (const phase of PHASES) {
      fireEvent.click(
        screen.getByRole('button', { name: new RegExp(`^Fold the lane ${PHASE_CONFIG[phase].label}`) })
      )
    }

    fireEvent.click(screen.getByRole('button', { name: 'Scroll the board right' }))

    expect(laneScrollStep()).toBe(346)
    await waitFor(() => expect(scroller.scrollLeft).toBe(laneScrollStep()))
  })

  it('refuses a card that is dropped on a folded lane', async () => {
    const fetchMock = vi.fn<(url: string | URL, init?: RequestInit) => Promise<Response>>(
      async (url) => {
        if (String(url).includes('/api/kanban/tickets')) {
          return jsonResponse({ tickets: [ticket({ phase: 'to-do' })] })
        }
        return jsonResponse({ ok: true })
      }
    )
    vi.stubGlobal('fetch', fetchMock)

    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      const lane = this.closest?.('[data-lane]')?.getAttribute('data-lane')
      if (lane) {
        const left = PHASES.indexOf(lane as (typeof PHASES)[number]) * 300
        return {
          left,
          right: left + 330,
          top: 0,
          bottom: 600,
          width: 330,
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

      fireEvent.click(screen.getByRole('button', { name: /^Fold the lane Done/ }))

      const handle = document.querySelector('[aria-roledescription="draggable"]') as HTMLElement
      expect(handle).toBeTruthy()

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

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
      })

      const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/phase'))
      expect(call).toBeFalsy()
      expect(screen.getByText(/The lane Done is folded/)).toBeTruthy()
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

    const asked: number[] = []
    scroller.scrollTo = vi.fn((options: ScrollToOptions) => {
      asked.push(options.left as number)
    }) as unknown as typeof scroller.scrollTo

    scroller.scrollLeft = 500
    fireEvent.scroll(scroller)

    scroller.scrollLeft = 0

    await act(async () => {
      useBentoStore.setState({ tickets: { 'BENTO-999': ticket({ phase: 'to-do' }) } })
    })
    await act(async () => {
      useBentoStore.setState({ tickets: { 'BENTO-999': ticket({ phase: 'in-progress' }) } })
    })

    expect(asked.length).toBeGreaterThanOrEqual(2)
    expect(asked.every((position) => position === 500)).toBe(true)
  })
})
