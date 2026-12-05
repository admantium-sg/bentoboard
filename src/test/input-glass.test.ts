import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const CSS_FILE = path.join(process.cwd(), 'src/app/globals.css')

/**
 * The icon of the search input is 16px wide and sits 12px from the left edge.
 * The text of the input must start behind it.
 */
const ICON_RIGHT_EDGE = 12 + 16

function css(): string {
  return fs.readFileSync(CSS_FILE, 'utf-8')
}

/** The rule of a class, with the body of the rule. */
function rule(source: string, className: string): string | null {
  const pattern = new RegExp(`\\.${className.replace(/[-]/g, '\\-')}\\s*\\{([^}]*)\\}`)
  const match = pattern.exec(source)
  return match === null ? null : match[1]
}

describe('the glass input', () => {
  it('gives an input with a leading icon a left padding that clears the icon', () => {
    const source = css()
    const body = rule(source, 'input-glass--icon')
    expect(body).not.toBeNull()

    const padding = /padding-left:\s*([\d.]+)rem/.exec(body ?? '')
    expect(padding).not.toBeNull()

    const paddingLeft = Number(padding?.[1]) * 16
    expect(paddingLeft).toBeGreaterThanOrEqual(ICON_RIGHT_EDGE)
  })

  it('declares the icon variant after the base rule, so the shorthand does not win', () => {
    const source = css()
    const base = source.indexOf('.input-glass {')
    const modifier = source.indexOf('.input-glass--icon {')

    expect(base).toBeGreaterThan(-1)
    expect(modifier).toBeGreaterThan(base)
  })
})
