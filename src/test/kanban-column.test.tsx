import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { Column } from '../components/kanban/Column'
import { PHASE_CONFIG } from '../lib/kanban-phase-config'
import type { KanbanTicket } from '../lib/types'

/** A card in a lane. */
function ticket(overrides: Partial<KanbanTicket> = {}): KanbanTicket {
  return {
    id: 'BENTO-999',
    project: 'bentoboard',
    acronym: 'BENTO',
    number: 999,
    title: 'A card in the lane',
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
    filePath: '/bentoboard/BENTO-999-a-card.md',
    modifiedAt: '2026-12-27T07:00:00Z',
    ...overrides,
  }
}

describe('the header of a lane', () => {
  afterEach(cleanup)

  it('keeps the name of the phase a heading when the lane cannot be folded', () => {
    // The board of a horizon holds lanes that cannot be folded.
    render(
      createElement(Column, {
        phase: 'to-do',
        config: PHASE_CONFIG['to-do'],
        tickets: [],
      })
    )

    expect(screen.getByRole('heading', { level: 2, name: 'To Do' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Fold the lane/ })).toBeNull()
  })

  it('keeps the name of the phase a heading next to the button of the fold', () => {
    render(
      createElement(Column, {
        phase: 'to-do',
        config: PHASE_CONFIG['to-do'],
        tickets: [],
        onToggleFold: () => {},
      })
    )

    expect(screen.getByRole('heading', { level: 2, name: 'To Do' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Fold the lane To Do, 0 cards' })).toBeTruthy()
  })

  it('names the number of the cards in the accessible name of the button', () => {
    render(
      createElement(Column, {
        phase: 'to-do',
        config: PHASE_CONFIG['to-do'],
        tickets: [ticket()],
        onToggleFold: () => {},
      })
    )

    // The number on the button of the header is the number of the cards of
    // the lane: a screen reader has to hear it.
    expect(screen.getByRole('button', { name: 'Fold the lane To Do, 1 card' })).toBeTruthy()
  })

  it('gives the button of the fold a focus ring', () => {
    render(
      createElement(Column, {
        phase: 'to-do',
        config: PHASE_CONFIG['to-do'],
        tickets: [],
        onToggleFold: () => {},
      })
    )

    const button = screen.getByRole('button', { name: 'Fold the lane To Do, 0 cards' })
    expect(button.className).toContain('focus-visible:outline-none')
    expect(button.className).toContain('focus-visible:ring-2')
  })
})

describe('the bar of a folded lane', () => {
  afterEach(cleanup)

  it('names the number of the cards in the accessible name of the bar', () => {
    render(
      createElement(Column, {
        phase: 'to-do',
        config: PHASE_CONFIG['to-do'],
        tickets: [ticket()],
        folded: true,
        onToggleFold: () => {},
      })
    )

    expect(screen.getByRole('button', { name: 'Unfold the lane To Do, 1 card' })).toBeTruthy()
  })

  it('writes the name of the phase in the text colour of the theme', () => {
    render(
      createElement(Column, {
        phase: 'to-do',
        config: PHASE_CONFIG['to-do'],
        tickets: [],
        folded: true,
        onToggleFold: () => {},
      })
    )

    const bar = screen.getByRole('button', { name: 'Unfold the lane To Do, 0 cards' })

    // The colour of the phase stays on the bar: the name of the phase wears
    // the text colour of the theme, the tint of the phase colour behind it
    // does not reach the contrast of 4.5:1 in the light theme.
    const probe = document.createElement('span')
    probe.style.border = `1px solid ${PHASE_CONFIG['to-do'].color}88`
    expect(bar.style.border).toBe(probe.style.border)
    const label = bar.querySelector('span') as HTMLElement
    expect(label.style.color).toBe('var(--text-primary)')
    expect(label.textContent).toBe('To Do')
  })

  it('gives the bar a focus ring', () => {
    render(
      createElement(Column, {
        phase: 'to-do',
        config: PHASE_CONFIG['to-do'],
        tickets: [],
        folded: true,
        onToggleFold: () => {},
      })
    )

    const bar = screen.getByRole('button', { name: 'Unfold the lane To Do, 0 cards' })
    expect(bar.className).toContain('focus-visible:outline-none')
    expect(bar.className).toContain('focus-visible:ring-2')
  })
})
