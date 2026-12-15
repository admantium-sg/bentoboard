import { describe, expect, it } from 'vitest'

import { buildTree, countTree, filterTree, flattenFiles, sortFilesByTimestamp, sortTreeByTimestamp } from '../lib/file-tree'

describe('sortTreeByTimestamp', () => {
  it('orders the files of every folder by time, newest first, and keeps folders in place', () => {
    const tree = buildTree([
      { path: 'old.md', type: 'file', modifiedAt: '2026-01-01T00:00:00Z' },
      { path: 'new.md', type: 'file', modifiedAt: '2026-12-01T00:00:00Z' },
      { path: 'never.md', type: 'file' },
      { path: 'folder', type: 'directory' },
      { path: 'folder/old.md', type: 'file', modifiedAt: '2026-01-01T00:00:00Z' },
      { path: 'folder/new.md', type: 'file', modifiedAt: '2026-12-01T00:00:00Z' },
    ])

    const sorted = sortTreeByTimestamp(tree)
    expect(sorted.map((node) => node.name)).toEqual(['folder', 'new.md', 'old.md', 'never.md'])
    expect(sorted[0].children?.map((node) => node.name)).toEqual(['new.md', 'old.md'])
    // the input stays untouched, so toggling back renders the name order again
    expect(tree[1].name).toBe('never.md')
  })

  it('orders by the real time, not by the text of the date', () => {
    // 09:03:35+01:00 is 08:03:35 UTC, 09:00:00+00:00 is 09:00:00 UTC —
    // the second one is the newer commit, although its text is the smaller one.
    const tree = buildTree([
      { path: 'offset.md', type: 'file', modifiedAt: '2026-12-13T09:03:35+01:00' },
      { path: 'utc.md', type: 'file', modifiedAt: '2026-12-13T09:00:00+00:00' },
    ])

    const sorted = sortTreeByTimestamp(tree)
    expect(sorted.map((node) => node.name)).toEqual(['utc.md', 'offset.md'])
  })

  it('puts a file with a date that cannot be read behind the others', () => {
    const tree = buildTree([
      { path: 'broken.md', type: 'file', modifiedAt: 'not a date' },
      { path: 'new.md', type: 'file', modifiedAt: '2026-12-01T00:00:00Z' },
    ])

    const sorted = sortTreeByTimestamp(tree)
    expect(sorted.map((node) => node.name)).toEqual(['new.md', 'broken.md'])
  })
})

describe('sortFilesByTimestamp', () => {
  it('orders a flat list of files by time, newest first, and keeps the input untouched', () => {
    const files = flattenFiles(buildTree([
      { path: 'ideas/old.md', type: 'file', modifiedAt: '2026-01-01T00:00:00Z' },
      { path: 'new.md', type: 'file', modifiedAt: '2026-12-01T00:00:00Z' },
      { path: 'never.md', type: 'file' },
    ]))

    const sorted = sortFilesByTimestamp(files)
    expect(sorted.map((file) => file.name)).toEqual(['new.md', 'old.md', 'never.md'])
    // the input stays untouched, so toggling back renders the name order again
    expect(files.map((file) => file.name)).toEqual(['old.md', 'never.md', 'new.md'])
  })

  it('orders by the real time, not by the text of the date', () => {
    const files = flattenFiles(buildTree([
      { path: 'offset.md', type: 'file', modifiedAt: '2026-12-13T09:03:35+01:00' },
      { path: 'utc.md', type: 'file', modifiedAt: '2026-12-13T09:00:00+00:00' },
    ]))

    expect(sortFilesByTimestamp(files).map((file) => file.name)).toEqual(['utc.md', 'offset.md'])
  })
})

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

describe('the modification time of a file', () => {
  it('keeps the date of a file through the tree', () => {
    const tree = buildTree([
      { path: 'inbox/capture.md', type: 'file', size: 10, modifiedAt: '2026-12-02T18:13:00Z' },
    ])

    const capture = tree[0].children?.[0]
    expect(capture?.name).toBe('capture.md')
    expect(capture?.modifiedAt).toBe('2026-12-02T18:13:00Z')
  })

  it('leaves a folder without a date', () => {
    const tree = buildTree([
      { path: 'inbox', type: 'directory' },
    ])

    expect(tree[0].type).toBe('directory')
    expect(tree[0].modifiedAt).toBeUndefined()
  })

  it('carries the date into the flat file list', () => {
    const tree = buildTree([
      { path: 'inbox/second.md', type: 'file', size: 34, modifiedAt: '2026-07-01T10:00:00Z' },
      { path: 'inbox/first.md', type: 'file', size: 12 },
    ])

    const files = flattenFiles(tree)
    expect(files.map((file) => file.name)).toEqual(['first.md', 'second.md'])
    expect(files[0].modifiedAt).toBeUndefined()
    expect(files[1].modifiedAt).toBe('2026-07-01T10:00:00Z')
  })
})
