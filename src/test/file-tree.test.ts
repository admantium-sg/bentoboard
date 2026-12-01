import { describe, expect, it } from 'vitest'

import { buildTree, countTree, filterTree } from '../lib/file-tree'

describe('buildTree', () => {
  it('nests folders and files, folders first', () => {
    const tree = buildTree([
      { path: 'projects/demo/backlog/T-1.md', type: 'file', size: 10 },
      { path: 'projects/demo/backlog/T-2.md', type: 'file', size: 20 },
      { path: 'README.md', type: 'file', size: 30 },
    ])

    expect(tree.map((node) => node.name)).toEqual(['projects', 'README.md'])

    const demo = tree[0].children?.[0]
    expect(demo?.name).toBe('demo')
    expect(demo?.children?.map((node) => node.name)).toEqual(['backlog'])

    const backlog = demo?.children?.[0]
    expect(backlog?.type).toBe('directory')
    expect(backlog?.children?.map((node) => node.name)).toEqual(['T-1.md', 'T-2.md'])
    expect(backlog?.children?.[0].size).toBe(10)
  })

  it('keeps a folder that holds nothing but a hidden file', () => {
    const tree = buildTree([
      { path: 'projects/demo/backlog/.gitkeep', type: 'file' },
      { path: 'projects/demo/backlog', type: 'directory' },
    ])

    const backlog = tree[0].children?.[0].children?.[0]
    expect(backlog?.name).toBe('backlog')
    expect(backlog?.children).toEqual([])
  })

  it('leaves out hidden names and their content', () => {
    const tree = buildTree([
      { path: '.git/config', type: 'file' },
      { path: '.github/workflows/ci.yml', type: 'file' },
      { path: 'node_modules/pkg/index.js', type: 'file' },
      { path: 'docs/readme.md', type: 'file' },
    ])

    expect(tree.map((node) => node.name)).toEqual(['docs'])
  })
})

describe('filterTree', () => {
  const tree = buildTree([
    { path: 'projects/demo/backlog/T-1.md', type: 'file' },
    { path: 'research/openai/note.md', type: 'file' },
    { path: 'README.md', type: 'file' },
  ])

  it('keeps the folders that lead to a match', () => {
    const filtered = filterTree(tree, 'note')

    expect(filtered.map((node) => node.name)).toEqual(['research'])
    expect(filtered[0].children?.[0].name).toBe('openai')
    expect(filtered[0].children?.[0].children?.[0].name).toBe('note.md')
  })

  it('keeps everything below a folder that matches itself', () => {
    const filtered = filterTree(tree, 'demo')

    expect(filtered[0].name).toBe('projects')
    expect(filtered[0].children?.[0].name).toBe('demo')
    expect(filtered[0].children?.[0].children?.[0].name).toBe('backlog')
  })

  it('returns the tree unchanged without a term', () => {
    expect(filterTree(tree, '   ')).toBe(tree)
  })
})

describe('countTree', () => {
  it('counts folders and files', () => {
    const tree = buildTree([
      { path: 'projects/demo/backlog/T-1.md', type: 'file' },
      { path: 'projects/demo/in-progress', type: 'directory' },
      { path: 'README.md', type: 'file' },
    ])

    expect(countTree(tree)).toEqual({ folders: 4, files: 2 })
  })
})
