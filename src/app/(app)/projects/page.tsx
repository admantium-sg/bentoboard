'use client'

import { useMemo, useState, useEffect, useCallback } from 'react'
import { useBentoStore } from '@/lib/store'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, closestCenter, useSensor, useSensors, PointerSensor } from '@dnd-kit/core'
import { FolderOpen, Plus } from 'lucide-react'
import { BOARD_ROOT } from '@/lib/board'
import { landsBefore } from '@/lib/project-order'
import { ProjectCard, type ProjectCardData } from '@/components/projects/ProjectCard'
import { HorizonList } from '@/components/projects/HorizonList'

/** The boards of the workspace. */
type ProjectInfo = ProjectCardData

/** The types a project can carry. Any other value renders too, trimmed to three characters. */
const PROJECT_TYPES = [
  { value: 'dev', label: 'dev — a project with a code repository' },
  { value: 'org', label: 'org — a group of boards, no code' },
  { value: 'arc', label: 'arc — archived' },
]

async function loadProjects(): Promise<ProjectInfo[]> {
  const res = await fetch('/api/kanban/projects')
  if (!res.ok) throw new Error('Failed to fetch projects')
  const data = await res.json()
  return (data.projects || []) as ProjectInfo[]
}

/**
 * Does the dragged card land before the card it was dropped on?
 *
 * The pointer is the middle of the dragged card. The card lands before the
 * target when the pointer is in the left half of it or above its centre —
 * the reading order of the grid is left to right and top to bottom. It lands
 * after the target otherwise.
 */
function isBeforeTarget(event: DragEndEvent): boolean {
  const over = event.over
  const activeRect = event.active.rect.current.translated
  if (!over || !activeRect) return true

  return landsBefore(
    { x: activeRect.left + activeRect.width / 2, y: activeRect.top + activeRect.height / 2 },
    over.rect
  )
}

export default function ProjectsPage() {
  const { projects, selectedProject, setSelectedProject } = useBentoStore()
  const [isLoading, setIsLoading] = useState(false)
  const [isProjectDialogOpen, setIsProjectDialogOpen] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectType, setNewProjectType] = useState('dev')
  const [newProjectRepo, setNewProjectRepo] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [activeSlug, setActiveSlug] = useState<string | null>(null)
  const { error, showError, dismissError } = useErrorPopup()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  /** The project that is dragged right now. */
  const activeProject = useMemo(
    () => projects.find((project) => project.slug === activeSlug) ?? null,
    [projects, activeSlug]
  )

  /** Read the list of the boards again — the order comes from the repository. */
  const refresh = useCallback(async () => {
    const list = await loadProjects()
    useBentoStore.getState().setProjects(list)
  }, [])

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
        body: JSON.stringify({
          slug: projectSlug,
          type: newProjectType,
          repo: newProjectType === 'dev' ? newProjectRepo.trim() : null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setCreateError(data.error ?? 'The project could not be created')
        return
      }
      setIsProjectDialogOpen(false)
      setNewProjectName('')
      setNewProjectRepo('')
      // the new board is in the list right away
      const list = await loadProjects()
      useBentoStore.getState().setProjects(list)
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'The project could not be created')
    } finally {
      setIsCreating(false)
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const slug = event.active.data.current?.slug
    if (typeof slug === 'string') setActiveSlug(slug)
  }

  /**
   * Put a card at a chosen place of the grid.
   *
   * The grid is read left to right and top to bottom: a card that is dropped
   * on another card takes its place, before the card it was dropped on when
   * the pointer is in the left half of it or above its centre, after it
   * otherwise.
   */
  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setActiveSlug(null)
    if (!over) return

    const slug = active.data.current?.slug
    const overSlug = over.data.current?.slug
    if (typeof slug !== 'string' || typeof overSlug !== 'string') return
    if (slug === overSlug) return

    // The list without the card that is moved.
    const rest = projects.filter((project) => project.slug !== slug)
    const overIndex = rest.findIndex((project) => project.slug === overSlug)
    if (overIndex < 0) return

    const targetIndex = isBeforeTarget(event) ? overIndex : overIndex + 1

    try {
      const res = await fetch(`/api/kanban/project/${slug}/order`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ index: targetIndex }),
      })
      if (!res.ok) {
        showError(`Could not reorder ${slug}`)
        return
      }
      // The order is read again, so the cards keep their place after a reload.
      await refresh()
    } catch (error) {
      console.error('Failed to reorder the projects:', error)
      showError(`Could not reorder ${slug}`)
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
          <label htmlFor="project-name" className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Project Name
          </label>
          <input
            id="project-name"
            type="text"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            placeholder="e.g. bentoboard"
            className="input-glass w-full px-3 py-2 text-[14px]"
            autoFocus
          />
          <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {projectSlug ? `The board is created in ${BOARD_ROOT}/${projectSlug}` : 'Letters, numbers, dots, dashes and underscores.'}
          </p>
        </div>
        <div>
          <label htmlFor="project-type" className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Type
          </label>
          <select
            id="project-type"
            value={newProjectType}
            onChange={(e) => setNewProjectType(e.target.value)}
            className="input-glass w-full px-3 py-2 text-[14px]"
          >
            {PROJECT_TYPES.map((type) => (
              <option key={type.value} value={type.value}>{type.label}</option>
            ))}
          </select>
        </div>
        {newProjectType === 'dev' && (
          <div>
            <label htmlFor="project-repo" className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Repository
            </label>
            <input
              id="project-repo"
              type="text"
              value={newProjectRepo}
              onChange={(e) => setNewProjectRepo(e.target.value)}
              placeholder="github.com/owner/name"
              className="input-glass w-full px-3 py-2 text-[14px] font-mono"
            />
            <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              The code repository of the project, without the protocol.
            </p>
          </div>
        )}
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
        <HorizonList />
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

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard
              key={project.slug}
              project={project}
              selected={selectedProject === project.slug}
              onSelect={setSelectedProject}
            />
          ))}
        </div>

        <DragOverlay>
          {activeProject ? (
            <div
              className="glass-card p-4 opacity-90 cursor-grabbing"
              style={{ transform: 'rotate(3deg)', minWidth: 220 }}
            >
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {activeProject.name}
                </span>
                <span className="text-[12px] font-mono" style={{ color: 'var(--text-muted)' }}>
                  {activeProject.slug}
                </span>
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <HorizonList />

      {newProjectDialog}
      <ErrorPopup error={error} onDismiss={dismissError} />
    </div>
  )
}
