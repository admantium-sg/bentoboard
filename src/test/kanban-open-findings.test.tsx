import { createElement } from 'react'
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../components/kanban/Board'
import { HorizonBoard } from '../components/kanban/HorizonBoard'
import { HorizonSelector, ALL_HORIZONS } from '../components/kanban/HorizonSelector'
import { laneScrollStep, LANE_FOLDED_WIDTH } from '../lib/kanban-board'
import { useBentoStore } from '../lib/store'
import { PHASES } from '../lib/phases'
import type { KanbanTicket } from '../lib/types'

configure({ asyncUtilTimeout: 10000 })

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function ticket(overrides: Partial<KanbanTicket> = {}): KanbanTicket {
  return {
    id: 'DEMO-001',
    project: 'demo',
    acronym: 'DEMO',
    number: 1,
    title: 'One',
    description: '',
    tasks: [],
    acceptanceCriteria: [],
    questions: [],
    assumptions: [],
    priority: 'medium',
    metadata: {},
    phase: 'to-do',
    phaseHistory: [],
    attempts: [],
    filePath: '/demo/to-do/DEMO-001-one.md',
    modifiedAt: '2026-12-27T10:00:00Z',
    ...overrides,
  }
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

function laneGeometry(): Array<{ phase: string; left: number; width: number }> {
  let left = 0
  return [...document.querySelectorAll('[data-lane]')].map((lane) => {
    const phase = lane.getAttribute('data-lane') ?? ''
    const folded = lane.getAttribute('data-folded') !== null
    const width = folded ? LANE_FOLDED_WIDTH : 330
    const offset = left
    left += width + 16
    return { phase, left: offset, width }
  })
}

describe('the reorder of a card with a chosen horizon', () => {
  const fetchMock = vi.fn<(url: string | URL, init?: RequestInit) => Promise<Response>>()

  beforeEach(() => {
    useBentoStore.setState({ tickets: {} })
    fetchMock.mockImplementation(async (url) => {
      const address = String(url)
      if (address.includes('/api/kanban/horizons')) {
        return jsonResponse({ horizons: [{ name: 'week', tickets: [] }] })
      }
      if (address.includes('/api/kanban/tickets')) {
        return jsonResponse({
          tickets: [
            ticket({ id: 'DEMO-001', number: 3, horizon: 'week' }),
            ticket({ id: 'DEMO-002', number: 2 }),
            ticket({ id: 'DEMO-003', number: 1, horizon: 'week' }),
          ],
        })
      }
      return jsonResponse({ ok: true })
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useBentoStore.setState({ tickets: {} })
  })

  it('writes the index of the lane of the project, not the index of the shown cards', async () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList?.contains('glass-card')) {
        const text = this.textContent ?? ''
        if (text.includes('DEMO-001')) return rect(0, 20, 330, 180)
        if (text.includes('DEMO-003')) return rect(400, 20, 330, 180)
        return rect(800, 20, 330, 180)
      }
      const lane = this.closest?.('[data-lane]')
      if (lane) {
        const phase = lane.getAttribute('data-lane') ?? ''
        const index = PHASES.indexOf(phase as (typeof PHASES)[number])
        return rect(1000 + index * 400, 0, 330, 600)
      }
      return originalRect.call(this)
    }

    try {
      render(createElement(Board, { project: 'demo' }))
      await screen.findByText('8 lanes')

      const selector = screen.getByLabelText('Horizon') as HTMLSelectElement
      await waitFor(() =>
        expect([...selector.querySelectorAll('option')].map((option) => option.value)).toContain('week')
      )
      fireEvent.change(selector, { target: { value: 'week' } })

      await screen.findByText('DEMO-001')
      await waitFor(() => expect(screen.queryByText('DEMO-002')).toBeNull())

      const handle = document.querySelector('[aria-roledescription="draggable"]') as HTMLElement
      expect(handle).toBeTruthy()

      fireEvent.pointerDown(handle, {
        clientX: 20,
        clientY: 100,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
      fireEvent.pointerMove(handle, {
        clientX: 565,
        clientY: 150,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
      fireEvent.pointerUp(handle, {
        clientX: 565,
        clientY: 150,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })

      await waitFor(() => {
        const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/order'))
        expect(call).toBeTruthy()
        expect(String(call?.[1]?.body)).toContain('"index":2')
      })
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })
})

describe('the arrows of the board at the end of the content', () => {
  beforeEach(() => {
    useBentoStore.setState({ tickets: {} })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url).includes('/api/kanban/horizons')) {
          return jsonResponse({ horizons: [{ name: 'week', tickets: [] }] })
        }
        return jsonResponse({ tickets: [] })
      })
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useBentoStore.setState({ tickets: {} })
  })

  it('follows the content of the board when the scroll cannot move', async () => {
    render(createElement(Board, { project: 'demo' }))
    await screen.findByText('8 lanes')

    const scroller = screen.getByTestId('board-scroller')
    Object.defineProperty(scroller, 'scrollWidth', { value: 1000, configurable: true })
    Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true })

    scroller.scrollLeft = 500
    fireEvent.scroll(scroller)

    expect(screen.getByRole('button', { name: 'Scroll the board left' }).hasAttribute('disabled')).toBe(false)
    expect(screen.getByRole('button', { name: 'Scroll the board right' }).hasAttribute('disabled')).toBe(false)

    Object.defineProperty(scroller, 'scrollWidth', { value: 400, configurable: true })
    scroller.scrollLeft = 0

    fireEvent.click(screen.getByRole('button', { name: 'Scroll the board left' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Scroll the board left' }).hasAttribute('disabled')).toBe(true)
    )
    expect(screen.getByRole('button', { name: 'Scroll the board right' }).hasAttribute('disabled')).toBe(true)
  })
})

describe('a card that is dropped on a folded lane', () => {
  const fetchMock = vi.fn<(url: string | URL, init?: RequestInit) => Promise<Response>>()

  beforeEach(() => {
    useBentoStore.setState({ tickets: {} })
    fetchMock.mockImplementation(async (url) => {
      const address = String(url)
      if (address.includes('/api/kanban/horizons')) {
        return jsonResponse({ horizons: [] })
      }
      if (address.includes('/api/kanban/tickets')) {
        return jsonResponse({ tickets: [ticket({ id: 'DEMO-001', phase: 'backlog' })] })
      }
      return jsonResponse({ ok: true })
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useBentoStore.setState({ tickets: {} })
  })

  it('refuses the card and names the lane that is folded', async () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      const lane = this.closest?.('[data-lane]')
      if (lane) {
        const phase = lane.getAttribute('data-lane') ?? ''
        if (phase === 'backlog') return rect(0, 0, 330, 600)
        if (phase === 'to-do') return rect(400, 0, 40, 600)
        const index = PHASES.indexOf(phase as (typeof PHASES)[number])
        return rect(1000 + index * 400, 0, 330, 600)
      }
      return originalRect.call(this)
    }

    try {
      render(createElement(Board, { project: 'demo' }))
      await screen.findByText('8 lanes')
      await screen.findByText('DEMO-001')

      fireEvent.click(screen.getByRole('button', { name: /^Fold the lane To Do/ }))
      await waitFor(() => expect(document.querySelector('[data-folded]')).toBeTruthy())

      const handle = document.querySelector('[aria-roledescription="draggable"]') as HTMLElement
      expect(handle).toBeTruthy()

      fireEvent.pointerDown(handle, {
        clientX: 20,
        clientY: 100,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
      fireEvent.pointerMove(handle, {
        clientX: 420,
        clientY: 300,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
      fireEvent.pointerUp(handle, {
        clientX: 420,
        clientY: 300,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })

      await waitFor(() => expect(screen.getByText(/The lane To Do is folded/)).toBeTruthy())
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes('/phase'))
      ).toBe(false)
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })
})

describe('the scroll of the board over a folded lane', () => {
  beforeEach(() => {
    useBentoStore.setState({ tickets: {} })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url).includes('/api/kanban/horizons')) {
          return jsonResponse({ horizons: [{ name: 'week', tickets: [] }] })
        }
        return jsonResponse({ tickets: [] })
      })
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useBentoStore.setState({ tickets: {} })
  })

  it('brings the next lane into the view when a folded bar stands before it', async () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      const lane = this.closest?.('[data-lane]')
      if (lane) {
        const phase = lane.getAttribute('data-lane') ?? ''
        const geometry = laneGeometry().find((entry) => entry.phase === phase)
        return rect(geometry?.left ?? 0, 0, geometry?.width ?? 330, 600)
      }
      return originalRect.call(this)
    }

    try {
      render(createElement(Board, { project: 'demo' }))
      await screen.findByText('8 lanes')

      fireEvent.click(screen.getByRole('button', { name: /^Fold the lane To Do/ }))
      await screen.findByRole('button', { name: /^Unfold the lane To Do/ })

      const scroller = screen.getByTestId('board-scroller')
      Object.defineProperty(scroller, 'scrollWidth', { value: 3000, configurable: true })
      Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true })
      fireEvent.scroll(scroller)

      const geometry = laneGeometry()
      const next = geometry.find((entry) => entry.phase === 'in-progress')
      expect(next).toBeTruthy()

      const scrollRight = screen.getByRole('button', { name: 'Scroll the board right' })
      await waitFor(() => expect(scrollRight.hasAttribute('disabled')).toBe(false), { timeout: 10000 })
      fireEvent.click(scrollRight)

      await waitFor(() => expect(scroller.scrollLeft).toBe(next?.left))
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })

  it('brings the previous lane into the view when a folded bar stands before it', async () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      const lane = this.closest?.('[data-lane]')
      if (lane) {
        const phase = lane.getAttribute('data-lane') ?? ''
        const geometry = laneGeometry().find((entry) => entry.phase === phase)
        const scroller = document.querySelector('[data-testid="board-scroller"]') as HTMLElement | null
        const left = (geometry?.left ?? 0) - (scroller?.scrollLeft ?? 0)
        return rect(left, 0, geometry?.width ?? 330, 600)
      }
      return originalRect.call(this)
    }

    try {
      render(createElement(Board, { project: 'demo' }))
      await screen.findByText('8 lanes')

      fireEvent.click(screen.getByRole('button', { name: /^Fold the lane In Progress/ }))
      await screen.findByRole('button', { name: /^Unfold the lane In Progress/ })

      const scroller = screen.getByTestId('board-scroller')
      Object.defineProperty(scroller, 'scrollWidth', { value: 3000, configurable: true })
      Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true })

      const geometry = laneGeometry()
      const current = geometry.find((entry) => entry.phase === 'in-review')
      const previous = geometry.find((entry) => entry.phase === 'to-do')
      expect(current).toBeTruthy()
      expect(previous).toBeTruthy()

      scroller.scrollLeft = current?.left ?? 0
      fireEvent.scroll(scroller)

      const scrollLeft = screen.getByRole('button', { name: 'Scroll the board left' })
      await waitFor(() => expect(scrollLeft.hasAttribute('disabled')).toBe(false), { timeout: 10000 })
      fireEvent.click(scrollLeft)

      await waitFor(() => expect(scroller.scrollLeft).toBe(previous?.left))
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })
})

describe('the board of a horizon', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows the error of a failed write of the phase', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const address = String(url)
        if (address.includes('/api/kanban/horizons')) {
          return jsonResponse({
            horizons: [
              {
                name: 'week',
                tickets: [{ id: 'DEMO-001', project: 'demo', phase: 'backlog', title: 'One' }],
              },
            ],
          })
        }
        if (address.includes('/api/kanban/tickets')) {
          return jsonResponse({
            tickets: [ticket({ id: 'DEMO-001', phase: 'backlog', horizon: 'week' })],
          })
        }
        if (init?.method === 'POST') {
          return jsonResponse({ message: 'The phase could not be written.' }, 500)
        }
        return jsonResponse({ ok: true })
      })
    )

    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      const lane = this.closest?.('[data-lane]')
      if (lane) {
        const phase = lane.getAttribute('data-lane') ?? ''
        const index = PHASES.indexOf(phase as (typeof PHASES)[number])
        return rect(index * 300, 0, 330, 600)
      }
      return originalRect.call(this)
    }

    try {
      render(createElement(HorizonBoard, { name: 'week' }))
      await screen.findByText('DEMO-001')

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
        clientX: 465,
        clientY: 300,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
      fireEvent.pointerUp(handle, {
        clientX: 465,
        clientY: 300,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })

      await waitFor(() => expect(screen.getByText('The phase could not be written.')).toBeTruthy())
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
    }
  })
})

describe('the options of the selector of a horizon', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('keeps the option of the sentinel when the registry holds a horizon named like it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url).includes('/api/kanban/horizons')) {
          return jsonResponse({ horizons: [{ name: ALL_HORIZONS, tickets: [] }] })
        }
        return jsonResponse({ horizons: [] })
      })
    )

    render(createElement(HorizonSelector, { value: ALL_HORIZONS, onChange: () => {} }))

    const select = screen.getByRole('combobox', { name: 'Horizon' }) as HTMLSelectElement
    await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(0))

    const sentinel = select.querySelector(`option[value="${ALL_HORIZONS}"]`) as HTMLOptionElement
    expect(sentinel).toBeTruthy()
    expect(sentinel.textContent).toBe('All tickets')
    expect(select.value).toBe(ALL_HORIZONS)
  })

  it('keeps the chosen horizon in the list when the registry no longer holds it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url).includes('/api/kanban/horizons')) {
          return jsonResponse({ horizons: [{ name: 'month', tickets: [] }] })
        }
        return jsonResponse({ horizons: [] })
      })
    )

    render(createElement(HorizonSelector, { value: 'week', onChange: () => {} }))

    const select = screen.getByRole('combobox', { name: 'Horizon' }) as HTMLSelectElement
    await waitFor(() =>
      expect([...select.querySelectorAll('option')].map((option) => option.value)).toContain('month')
    )

    const values = [...select.querySelectorAll('option')].map((option) => option.value)
    expect(values).toContain('week')
    expect(values).toContain(ALL_HORIZONS)
    expect(select.value).toBe('week')
  })

  it('scrolls the board by about one lane when the lanes carry no size', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url).includes('/api/kanban/horizons')) {
          return jsonResponse({ horizons: [] })
        }
        return jsonResponse({ tickets: [] })
      })
    )

    render(createElement(Board, { project: 'demo' }))
    await screen.findByText('8 lanes')

    const scroller = screen.getByTestId('board-scroller')
    Object.defineProperty(scroller, 'scrollWidth', { value: 1000, configurable: true })
    Object.defineProperty(scroller, 'clientWidth', { value: 400, configurable: true })
    fireEvent.scroll(scroller)

    fireEvent.click(screen.getByRole('button', { name: 'Scroll the board right' }))

    await waitFor(() => expect(scroller.scrollLeft).toBe(laneScrollStep()))
  })
})
