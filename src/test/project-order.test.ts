import { describe, expect, it } from 'vitest'

import {
  effectiveOrderKey,
  effectiveOrderKeys,
  landsBefore,
  neighbourGap,
  nextProjectOrder,
  normalizeProjectOrder,
  orderForIndex,
  orderInContent,
  projectOrder,
  setOrderInFrontmatter,
  sortProjectsByOrder,
} from '../lib/project-order'
import { parseProjectMeta, projectFileContent } from '../lib/project-meta'

function project(slug: string, order?: number | string | null) {
  return { slug, order }
}

describe('the order of a project', () => {
  it('reads the order of the frontmatter', () => {
    expect(projectOrder(project('bentoboard', 20))).toBe(20)
    expect(projectOrder(project('bentoboard', '19.5'))).toBe(19.5)
  })

  it('has no order without one', () => {
    expect(projectOrder(project('bentoboard'))).toBeNull()
    expect(projectOrder(project('bentoboard', null))).toBeNull()
  })

  it('ignores an order that is not a number', () => {
    expect(projectOrder(project('bentoboard', 'broken'))).toBeNull()
    expect(projectOrder(project('bentoboard', ''))).toBeNull()
  })
})

describe('the effective key of a project', () => {
  it('is the order of the project when it has one', () => {
    const list = [project('bentoboard', 20), project('todo', 5)]
    expect(effectiveOrderKey(list, 'bentoboard')).toBe(20)
    expect(effectiveOrderKey(list, 'todo')).toBe(5)
  })

  it('is derived when the project has no order', () => {
    const list = [project('alpha'), project('beta'), project('gamma')]
    const keys = effectiveOrderKeys(list)
    // The alphabetically first project without an order gets -1, the next -2.
    expect(keys.get('alpha')).toBe(-1)
    expect(keys.get('beta')).toBe(-2)
    expect(keys.get('gamma')).toBe(-3)
  })

  it('falls back to the derived key when the order is broken', () => {
    const list = [project('alpha', 'broken'), project('beta')]
    const keys = effectiveOrderKeys(list)
    expect(keys.get('alpha')).toBe(-1)
    expect(keys.get('beta')).toBe(-2)
  })
})

describe('the sort of the list', () => {
  it('puts the projects with an order first, the larger order higher', () => {
    const list = [
      project('alpha'),
      project('beta', 5),
      project('gamma', 20),
      project('delta'),
    ]
    expect(sortProjectsByOrder(list).map((entry) => entry.slug)).toEqual([
      'gamma',
      'beta',
      'alpha',
      'delta',
    ])
  })

  it('keeps the projects without an order in their alphabetical place', () => {
    const list = [project('delta'), project('alpha'), project('charlie'), project('bravo')]
    expect(sortProjectsByOrder(list).map((entry) => entry.slug)).toEqual([
      'alpha',
      'bravo',
      'charlie',
      'delta',
    ])
  })

  it('tie-breaks a duplicate order by the slug', () => {
    const list = [project('beta', 10), project('alpha', 10), project('gamma', 20)]
    expect(sortProjectsByOrder(list).map((entry) => entry.slug)).toEqual(['gamma', 'alpha', 'beta'])
  })

  it('does not break on a broken order', () => {
    const list = [project('alpha', 'broken'), project('beta', 3), project('gamma')]
    expect(sortProjectsByOrder(list).map((entry) => entry.slug)).toEqual(['beta', 'alpha', 'gamma'])
  })

  it('does not change the list it sorts', () => {
    const list = [project('beta'), project('alpha', 5)]
    sortProjectsByOrder(list)
    expect(list.map((entry) => entry.slug)).toEqual(['beta', 'alpha'])
  })
})

describe('the key of a drag', () => {
  const list = [project('alpha', 20), project('beta', 15), project('gamma', 10)]

  it('is between the two neighbours', () => {
    // The card is dropped between alpha (20) and gamma (10).
    const order = orderForIndex(list, list[1] as { slug: string; order: number }, 1)
    expect(order).toBe(15)
  })

  it('is above the list at the top', () => {
    const order = orderForIndex(list, list[2] as { slug: string; order: number }, 0)
    expect(order).toBe(21)
  })

  it('is below the list at the bottom', () => {
    const order = orderForIndex(list, list[0] as { slug: string; order: number }, 2)
    expect(order).toBe(9)
  })

  it('is the only key of an empty list', () => {
    const single = [project('alpha', 20)]
    expect(orderForIndex(single, single[0] as { slug: string; order: number }, 0)).toBe(1)
  })

  it('puts the moved project at the place it was dropped', () => {
    const moved = list[2] as { slug: string; order: number }
    const order = orderForIndex(list, moved, 0)
    const after = sortProjectsByOrder(
      list.map((entry) => (entry.slug === moved.slug ? { ...entry, order } : entry))
    )
    expect(after.map((entry) => entry.slug)).toEqual(['gamma', 'alpha', 'beta'])
  })

  it('measures the gap to the neighbours', () => {
    const moved = list[1] as { slug: string; order: number }
    const order = orderForIndex(list, moved, 1)
    expect(neighbourGap(list, moved, 1, order)).toBe(5)
  })
})

describe('the key of a new project', () => {
  it('is the smallest key of the list minus one', () => {
    const list = [project('alpha', 20), project('beta', 15)]
    expect(nextProjectOrder(list)).toBe(14)
  })

  it('lands behind the projects without an order', () => {
    const list = [project('alpha'), project('beta')]
    expect(nextProjectOrder(list)).toBe(-3)
  })

  it('is one for the first project of an empty list', () => {
    expect(nextProjectOrder([])).toBe(1)
  })
})

describe('the reading order of the grid', () => {
  const target = { left: 100, top: 100, width: 200, height: 120 }

  it('lands before the target when the pointer is in its left half', () => {
    expect(landsBefore({ x: 150, y: 200 }, target)).toBe(true)
  })

  it('lands before the target when the pointer is above its centre', () => {
    expect(landsBefore({ x: 250, y: 120 }, target)).toBe(true)
  })

  it('lands after the target when the pointer is right of it and below its centre', () => {
    expect(landsBefore({ x: 250, y: 200 }, target)).toBe(false)
  })
})

describe('the normalization of the list', () => {
  it('gives every project a clean number, the first one the largest', () => {
    const list = [project('alpha'), project('beta'), project('gamma')]
    const normalized = normalizeProjectOrder(list)
    expect(normalized.map((entry) => entry.order)).toEqual([3, 2, 1])
    expect(normalized.map((entry) => entry.project.slug)).toEqual(['alpha', 'beta', 'gamma'])
  })
})

describe('the order in the frontmatter', () => {
  it('creates the key when it is missing', () => {
    const content = setOrderInFrontmatter('---\nname: todo\n---\n\nThe goals.\n', 20)
    expect(content).toContain('order: 20')
    expect(content).toContain('name: todo')
    expect(content).toContain('The goals.')
  })

  it('overwrites the key without duplicating it', () => {
    const content = setOrderInFrontmatter('---\nname: todo\norder: 20\n---\n\nThe goals.\n', 5)
    expect(content).toContain('order: 5')
    expect(content.match(/order:/g)).toHaveLength(1)
    expect(content).toContain('name: todo')
    expect(content).toContain('The goals.')
  })

  it('keeps the other keys of the frontmatter', () => {
    const content = setOrderInFrontmatter(
      '---\nname: todo\ntype: org\nextra: keep me\n---\n\nThe goals.\n',
      3
    )
    expect(content).toContain('type: org')
    expect(content).toContain('extra: keep me')
    expect(content).toContain('order: 3')
  })

  it('writes the key into a file without a frontmatter', () => {
    const content = setOrderInFrontmatter('Just a note.\n', 7)
    expect(content).toContain('order: 7')
    expect(content).toContain('Just a note.')
  })

  it('reads the key back', () => {
    expect(orderInContent('---\nname: todo\norder: 20\n---\n')).toBe(20)
    expect(orderInContent('---\nname: todo\n---\n')).toBeNull()
    expect(orderInContent('Just a note.\n')).toBeNull()
    expect(orderInContent('---\norder: broken\n---\n')).toBeNull()
  })
})

describe('the metadata of a project keeps the order', () => {
  it('reads the order out of the frontmatter', () => {
    const content = '---\nname: todo\ntype: org\norder: 20\n---\n\nThe goals.\n'
    expect(parseProjectMeta(content, 'todo').order).toBe(20)
  })

  it('has no order when the frontmatter carries none', () => {
    expect(parseProjectMeta('---\nname: todo\n---\n', 'todo').order).toBeNull()
  })

  it('ignores an order that is not a number', () => {
    expect(parseProjectMeta('---\nname: todo\norder: broken\n---\n', 'todo').order).toBeNull()
  })

  it('keeps the order when the metadata is written', () => {
    const existing = '---\nname: todo\ntype: org\norder: 20\n---\n\nThe goals.\n'
    const content = projectFileContent({ name: 'todo', type: 'dev', repo: null }, existing)
    expect(content).toContain('order: 20')
    expect(content).toContain('type: dev')
    expect(content).toContain('The goals.')
  })

  it('keeps the order when the metadata is written without one', () => {
    const existing = '---\nname: todo\norder: 20\n---\n\nThe goals.\n'
    const content = projectFileContent({ name: 'todo', type: null, repo: null }, existing)
    expect(content).toContain('order: 20')
  })

  it('writes the order of a new project', () => {
    const content = projectFileContent({ name: 'todo', type: null, repo: null, order: -1 })
    expect(content).toContain('order: -1')
  })
})
