import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MarkdownView } from '../components/markdown/MarkdownView'

afterEach(() => {
  cleanup()
})

describe('the tables of a document', () => {
  it('draws a markdown table with a header and cells', () => {
    const content = ['| Phase | Date |', '|-------|------|', '| to-do | 2026-12-20 10:00:00 |', ''].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    const table = container.querySelector('table')
    expect(table).toBeTruthy()
    expect(table?.querySelectorAll('th')).toHaveLength(2)
    expect(table?.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(table?.querySelectorAll('td')).toHaveLength(2)
  })

  it('puts the table into a wrapper that scrolls sideways', () => {
    const content = ['| Phase | Date |', '|-------|------|', '| to-do | 2026-12-20 10:00:00 |', ''].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    const wrapper = container.querySelector('.table-scroll')
    expect(wrapper).toBeTruthy()
    expect(wrapper?.querySelector('table')).toBeTruthy()
  })

  it('gives an empty table a row that carries a dash', () => {
    const content = ['## Attempts', '| # | Phase | Question/Block |', '|---|-------|----------------|', ''].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    const placeholder = container.querySelectorAll('.table-placeholder')
    expect(placeholder).toHaveLength(1)
    expect(container.querySelectorAll('.table-placeholder td')).toHaveLength(3)
    expect(container.querySelectorAll('.table-placeholder td')[0].textContent).toBe('-')
  })

  it('keeps the rows of a table that has rows', () => {
    const content = ['| # | Phase |', '|---|-------|', '| 1 | in-progress |', ''].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    expect(container.querySelectorAll('.table-placeholder')).toHaveLength(0)
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
  })

  it('turns a raw html table into a table', () => {
    const content = [
      '<table>',
      '  <tr><th>Phase</th><th>Date</th></tr>',
      '  <tr><td>to-do</td><td>2026-12-20 10:00:00</td></tr>',
      '</table>',
      '',
    ].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    const table = container.querySelector('table')
    expect(table).toBeTruthy()
    expect(table?.querySelectorAll('th')).toHaveLength(2)
    expect(table?.querySelectorAll('tbody td')).toHaveLength(2)
    expect(screen.getByText('to-do')).toBeTruthy()
    expect(container.querySelector('.table-scroll table')).toBeTruthy()
  })

  it('gives a raw html table without rows a row that carries a dash', () => {
    const content = ['<table>', '  <tr><th>#</th><th>Phase</th></tr>', '</table>', ''].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    expect(container.querySelectorAll('.table-placeholder td')).toHaveLength(2)
  })

  it('keeps a pipe inside a cell of a raw html table', () => {
    const content = ['<table>', '  <tr><th>Cell</th></tr>', '  <tr><td>a | b</td></tr>', '</table>', ''].join('\n')

    const { container } = render(<MarkdownView content={content} />)

    expect(container.querySelector('tbody td')?.textContent).toBe('a | b')
  })
})
