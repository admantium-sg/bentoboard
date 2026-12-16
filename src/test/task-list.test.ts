import { describe, expect, it } from 'vitest'

import { taskMarkerInLine, toggleTaskLine } from '../lib/task-list'

describe('the marker of a task item', () => {
  it('is found behind the bullet of the list item', () => {
    const marker = taskMarkerInLine('- [ ] write the report')

    expect(marker).not.toBeNull()
    expect(marker!.checked).toBe(false)
    expect(marker!.index).toBe(2)
  })

  it('knows that a task is done', () => {
    expect(taskMarkerInLine('- [x] write the report')!.checked).toBe(true)
    expect(taskMarkerInLine('- [X] write the report')!.checked).toBe(true)
  })

  it('is found behind the other bullets', () => {
    expect(taskMarkerInLine('* [ ] one')!.checked).toBe(false)
    expect(taskMarkerInLine('+ [x] one')!.checked).toBe(true)
  })

  it('is found in a nested task', () => {
    const marker = taskMarkerInLine('  - [ ] one')

    expect(marker).not.toBeNull()
    expect(marker!.index).toBe(4)
  })

  it('is not there in a line without a task', () => {
    expect(taskMarkerInLine('write the report')).toBeNull()
    expect(taskMarkerInLine('- a normal item')).toBeNull()
    expect(taskMarkerInLine('')).toBeNull()
    expect(taskMarkerInLine('- [ ] the bracket is in the text')).not.toBeNull()
  })
})

describe('the toggle of a task', () => {
  it('flips the state of the line', () => {
    const content = '- [ ] one\n- [x] two\n'

    expect(toggleTaskLine(content, 1)).toBe('- [x] one\n- [x] two\n')
    expect(toggleTaskLine(content, 2)).toBe('- [ ] one\n- [ ] two\n')
  })

  it('leaves every other byte of the file alone', () => {
    const content = [
      '---',
      'name: note',
      '---',
      '',
      '# Note',
      '',
      '- [ ] write the report',
      '  - [x] the second one',
      '',
      'The text after the list.',
      '',
    ].join('\n')

    const toggled = toggleTaskLine(content, 7)

    expect(toggled).not.toBeNull()
    expect(toggled!.split('\n')[6]).toBe('- [x] write the report')
    expect(toggled!.split('\n')[7]).toBe('  - [x] the second one')
    expect(toggled!.split('\n').slice(0, 6)).toEqual(content.split('\n').slice(0, 6))
    expect(toggled!.split('\n').slice(8)).toEqual(content.split('\n').slice(8))
  })

  it('gives nothing back for a line without a task', () => {
    expect(toggleTaskLine('- [ ] one\n', 2)).toBeNull()
    expect(toggleTaskLine('- [ ] one\n', 0)).toBeNull()
    expect(toggleTaskLine('- one\n', 1)).toBeNull()
  })

  it('keeps the line ending of the file', () => {
    const content = '- [ ] one\r\n- [x] two\r\n'

    expect(toggleTaskLine(content, 1)).toBe('- [x] one\r\n- [x] two\r\n')
  })
})
