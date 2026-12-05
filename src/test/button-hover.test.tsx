import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { Button } from '../components/ui/Button'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success'

function button(variant: Variant): HTMLButtonElement {
  const { unmount } = render(<Button variant={variant}>Action</Button>)
  const element = screen.getByRole('button', { name: 'Action' }) as HTMLButtonElement
  unmount()
  return element
}

describe('the button', () => {
  afterEach(() => {
    cleanup()
  })

  it('points the cursor at the button', () => {
    expect(button('ghost').className).toContain('cursor-pointer')
  })

  it('keeps the arrow cursor away from a disabled button', () => {
    render(<Button variant="ghost" disabled>Action</Button>)
    const element = screen.getByRole('button', { name: 'Action' })

    expect(element.className).toContain('disabled:cursor-not-allowed')
    expect(element.hasAttribute('disabled')).toBe(true)
  })

  it('lights up the ghost variant on hover', () => {
    const className = button('ghost').className

    expect(className).toContain('enabled:hover:bg-[var(--nav-item-hover)]')
    expect(className).toContain('enabled:hover:text-[var(--text-primary)]')
  })

  it('lights up the other variants on hover as well', () => {
    expect(button('primary').className).toContain('enabled:hover:brightness-110')
    expect(button('danger').className).toContain('enabled:hover:brightness-110')
    expect(button('success').className).toContain('enabled:hover:brightness-110')
    expect(button('secondary').className).toContain('enabled:hover:bg-[var(--glass-bg-hover)]')
  })

  it('keeps the look of the variants at rest', () => {
    expect(button('primary').style.background).toBe('var(--accent)')
    expect(button('danger').style.background).toBe('var(--danger)')
    expect(button('success').style.background).toBe('var(--success)')
    // the ghost button has no background and no colour of its own
    expect(button('ghost').style.background).toBe('')
    expect(button('ghost').style.color).toBe('')
  })

  it('gives the secondary variant its background through the class list', () => {
    // an inline background would win over every hover rule
    expect(button('secondary').style.background).toBe('')
    expect(button('secondary').className).toContain('bg-[var(--glass-bg)]')
  })
})
