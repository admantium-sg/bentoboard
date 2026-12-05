'use client'

import { useMemo, useState, useEffect } from 'react'
import { useBentoStore } from '@/lib/store'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import Link from 'next/link'
import { ArrowRight, FolderOpen, Layers, Plus } from 'lucide-react'

/** The boards of the workspace. */
type ProjectInfo = { slug: string; name: string; acronym: string; color: string; ticketCounts: Record<string, number>; totalTickets: number }

async function loadProjects(): Promise<ProjectInfo[]> {
  const res = await fetch('/api/kanban/projects')
  if (!res.ok) throw new Error('Failed to fetch projects')
  const data = await res.json()
  return (data.projects || []) as ProjectInfo[]
}

export default function ProjectsPage() {
  const { projects, selectedProject, setSelectedProject } = useBentoStore()
  const [isLoading, setIsLoading] = useState(false)
  const [isProjectDialogOpen, setIsProjectDialogOpen] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchProjects() {
      setIsLoading(true)
      try {
        const list = await loadProjects()
        useBentoStore.getState().setProjects(list)
      } catch (error) {
        console.error('Failed to fetch projects:', error)
      } finally {
        setIsLoading(false)
      }
    }

    fetchProjects()
  }, [])

  /** The slug of a project: lower case, no spaces, no special characters. */
  const projectSlug = useMemo(() => newProjectName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, ''), [newProjectName])

  async function handleCreateProject() {
    if (!projectSlug) return
    setIsCreating(true)
    setCreateError(null)
    try {
      const res = await fetch('/api/kanban/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug: projectSlug }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setCreateError(data.error ?? 'The project could not be created')
        return
      }
      setIsProjectDialogOpen(false)
      setNewProjectName('')
      // the new board is in the list right away
      const list = await loadProjects()
      useBentoStore.getState().setProjects(list)
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'The project could not be created')
    } finally {
      setIsCreating(false)
    }
  }

  const newProjectButton = (
    <Button
      variant="primary"
      size="sm"
      icon={<Plus size={14} />}
      onClick={() => {
        setCreateError(null)
        setIsProjectDialogOpen(true)
      }}
    >
      New Project
    </Button>
  )

  const newProjectDialog = (
    <Dialog
      isOpen={isProjectDialogOpen}
      onClose={() => setIsProjectDialogOpen(false)}
      title="New Project"
      description="Create a new board with one folder per phase"
    >
      <div className="space-y-4">
        <div>
          <label className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Project Name
          </label>
          <input
            type="text"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            placeholder="e.g. bentoboard"
            className="input-glass w-full px-3 py-2 text-[14px]"
            autoFocus
          />
          <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {projectSlug ? `The board is created in projects/${projectSlug}` : 'Letters, numbers, dots, dashes and underscores.'}
          </p>
        </div>
        {createError !== null && (
          <p role="alert" className="text-[13px]" style={{ color: 'var(--text-danger, #f87171)' }}>
            {createError}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={() => setIsProjectDialogOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleCreateProject}
            loading={isCreating}
            disabled={!projectSlug || isCreating}
          >
            Create Project
          </Button>
        </div>
      </div>
    </Dialog>
  )

  const totalTickets = useMemo(() => {
    return projects.reduce((sum, p) => sum + (p.totalTickets || 0), 0)
  }, [projects])

  const activeProjects = projects.filter(p => p.ticketCounts && Object.values(p.ticketCounts || {}).some(count => count > 0))

  if (isLoading) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <PageHeader title="Projects" description="Kanban boards for your work" />
        <div className="glass-card p-12 text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-2 border-transparent border-t-[var(--accent)]"></div>
          <p className="mt-4" style={{ color: 'var(--text-muted)' }}>Loading projects...</p>
        </div>
      </div>
    )
  }

  if (projects.length === 0) {
    return (
      <div className="animate-fade-in max-w-5xl">
        <PageHeader
          title="Projects"
          description="Kanban boards for your work"
          actions={<div className="flex items-center gap-2">{newProjectButton}</div>}
        />
        <div className="glass-card p-12 text-center">
          <FolderOpen size={48} className="mx-auto mb-4" style={{ color: 'var(--text-muted)', opacity: 0.5 }} />
          <h3 className="text-lg font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>No projects found</h3>
          <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
            Projects are managed by AI agents in the projects folder.
          </p>
        </div>
        {newProjectDialog}
      </div>
    )
  }

  return (
    <div className="animate-fade-in max-w-5xl">
      <PageHeader
        title="Projects"
        description={`${totalTickets} tickets across ${projects.length} projects`}
        actions={
          <div className="flex items-center gap-3">
            <div className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{activeProjects.length}</span>
              {' active'}
            </div>
            {newProjectButton}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((project) => {
          const ticketCount = project.totalTickets || 0
          const inProgress = (project.ticketCounts?.['in-progress'] || 0)
          const blocked = (project.ticketCounts?.['blocked'] || 0)
          const done = (project.ticketCounts?.['done'] || 0)

          return (
            <Link
              key={project.slug}
              href={`/projects/${project.slug}`}
              onClick={() => setSelectedProject(project.slug)}
              className="group"
            >
              <div
                className={`
                  glass-card p-5 transition-all duration-200
                  ${selectedProject === project.slug ? 'border-2 border-[var(--accent)]' : 'border border-[var(--border)]'}
                `}
              >
                {/* Header */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                        style={{ backgroundColor: project.color }}
                      >
                        <span className="text-lg">📋</span>
                      </div>
                      {/* Stack icon badge */}
                      <div
                        className="absolute -top-1 -right-1 w-5 h-5 rounded-md flex items-center justify-center"
                        style={{ background: 'var(--accent)' }}
                      >
                        <Layers size={12} className="text-white" strokeWidth={2.5} />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {project.name}
                      </h3>
                      <p className="text-[12px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                        {project.slug}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Stats */}
                <div className="flex items-center gap-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  <span>{ticketCount} tickets</span>
                  <span>•</span>
                  {inProgress > 0 && (
                    <span className="flex items-center gap-1" style={{ color: 'var(--warning)' }}>
                      <span>{inProgress} in progress</span>
                    </span>
                  )}
                  {blocked > 0 && (
                    <span className="flex items-center gap-1" style={{ color: 'var(--danger)' }}>
                      <span>{blocked} blocked</span>
                    </span>
                  )}
                  {done > 0 && (
                    <span style={{ color: 'var(--success)' }}>
                      {done} done
                    </span>
                  )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between mt-3 pt-3" style={{ borderTop: '1px solid var(--divider)' }}>
                  <div className="flex flex-wrap gap-2">
                    {project.ticketCounts && Object.entries(project.ticketCounts).map(([phase, count]) => {
                      const isHigh = count > 10
                      return (
                        <span
                          key={phase}
                          className="px-2 py-0.5 rounded-md text-[11px] font-medium"
                          style={{
                            background: isHigh ? 'var(--accent-muted)' : 'transparent',
                            color: isHigh ? 'var(--accent-text)' : 'var(--text-muted)',
                          }}
                        >
                          {count} {phase}
                        </span>
                      )
                    })}
                  </div>
                  <ArrowRight size={16} className="flex-shrink-0 group-hover:translate-x-1 transition-transform" style={{ color: 'var(--text-muted)' }} />
                </div>
              </div>
            </Link>
          )
        })}
      </div>

      {newProjectDialog}
    </div>
  )
}
