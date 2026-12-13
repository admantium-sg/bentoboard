import { describe, expect, it } from 'vitest'

import {
  emptyProjectMeta,
  parseProjectMeta,
  projectFileContent,
  projectFilePath,
  projectTypeLabel,
} from '../lib/project-meta'

describe('the metadata of a project', () => {
  it('reads the frontmatter of the project file', () => {
    const content = [
      '---',
      'name: bentoboard',
      'type: dev',
      'repo: github.com/admantium-sg/bentoboard',
      '---',
      '',
      'The kanban board of BentoBoard.',
    ].join('\n')

    const meta = parseProjectMeta(content, 'bentoboard')

    expect(meta.name).toBe('bentoboard')
    expect(meta.type).toBe('dev')
    expect(meta.repo).toBe('github.com/admantium-sg/bentoboard')
  })

  it('falls back to the slug when the file carries no frontmatter', () => {
    const meta = parseProjectMeta('# Just a note\n', 'todo')

    expect(meta).toEqual({ name: 'todo', type: null, repo: null, order: null })
  })

  it('falls back to the slug when the frontmatter is malformed', () => {
    const meta = parseProjectMeta('---\nname: [unclosed\n---\nbody\n', 'todo')

    expect(meta.name).toBe('todo')
    expect(meta.type).toBe(null)
  })

  it('falls back to the slug when the name is missing', () => {
    const meta = parseProjectMeta('---\ntype: org\n---\n', 'todo')

    expect(meta.name).toBe('todo')
    expect(meta.type).toBe('org')
  })

  it('has no metadata without a file', () => {
    expect(emptyProjectMeta('todo')).toEqual({ name: 'todo', type: null, repo: null, order: null })
  })

  it('builds the path of the project file', () => {
    expect(projectFilePath('bentoboard')).toBe('bentoboard/projects/bentoboard/project.md')
  })
})

describe('the label of a type', () => {
  it('keeps a short type', () => {
    expect(projectTypeLabel('dev')).toBe('dev')
    expect(projectTypeLabel('org')).toBe('org')
    expect(projectTypeLabel('arc')).toBe('arc')
  })

  it('trims a type to three characters', () => {
    expect(projectTypeLabel('organization')).toBe('org')
    expect(projectTypeLabel('DEVELOPMENT')).toBe('dev')
  })

  it('has no label without a type', () => {
    expect(projectTypeLabel(null)).toBe(null)
    expect(projectTypeLabel('')).toBe(null)
    expect(projectTypeLabel('   ')).toBe(null)
  })
})

describe('writing the project file', () => {
  it('writes the name, the type and the repository', () => {
    const content = projectFileContent({
      name: 'bentoboard',
      type: 'dev',
      repo: 'github.com/admantium-sg/bentoboard',
    })

    expect(content).toContain('name: bentoboard')
    expect(content).toContain('type: dev')
    expect(content).toContain('repo: github.com/admantium-sg/bentoboard')
    expect(content.startsWith('---\n')).toBe(true)
  })

  it('writes no repository for a project without one', () => {
    const content = projectFileContent({ name: 'todo', type: 'org', repo: null })

    expect(content).toContain('type: org')
    expect(content).not.toContain('repo:')
  })

  it('keeps the body and the keys it does not own', () => {
    const existing = [
      '---',
      'name: bentoboard',
      'type: org',
      'extra: keep me',
      '---',
      '',
      'The goals of the project.',
    ].join('\n')

    const content = projectFileContent({ name: 'bentoboard', type: 'dev', repo: null }, existing)

    expect(content).toContain('type: dev')
    expect(content).toContain('extra: keep me')
    expect(content).toContain('The goals of the project.')
  })

  it('round trips through the parser', () => {
    const content = projectFileContent({
      name: 'bentoboard',
      type: 'dev',
      repo: 'github.com/admantium-sg/bentoboard',
    })

    expect(parseProjectMeta(content, 'bentoboard')).toEqual({
      name: 'bentoboard',
      type: 'dev',
      repo: 'github.com/admantium-sg/bentoboard',
      order: null,
    })
  })
})

describe('the migration of the existing projects', () => {
  const migration = [
    { slug: 'bentoboard', type: 'dev', repo: 'github.com/admantium-sg/bentoboard' },
    { slug: 'openclaw-kanban-dashboard', type: 'arc', repo: null },
    { slug: 'universal-skill-converter', type: 'dev', repo: 'github.com/admantium-sg/universal-skill-converter' },
    { slug: 'vimberlin.de', type: 'dev', repo: 'github.com/wikimatze/wikimatze.de' },
    { slug: 'todo', type: 'org', repo: null },
  ]

  it('gives every project a file with a name, a type and a repository', () => {
    for (const project of migration) {
      const content = projectFileContent({ name: project.slug, type: project.type, repo: project.repo })
      const meta = parseProjectMeta(content, project.slug)

      expect(meta.name).toBe(project.slug)
      expect(meta.type).toBe(project.type)
      expect(meta.repo).toBe(project.repo)
    }
  })

  it('gives a repository only to a dev project', () => {
    for (const project of migration) {
      if (project.type !== 'dev') {
        expect(project.repo).toBe(null)
      }
    }
  })
})
