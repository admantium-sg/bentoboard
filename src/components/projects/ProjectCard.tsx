'use client'

import { useDraggable, useDroppable } from '@dnd-kit/core'
import Link from 'next/link'
import { ArrowRight, GripVertical, Layers, Pencil } from 'lucide-react'

import { BOARD_ROOT } from '@/lib/board'
import { projectTypeLabel } from '@/lib/project-meta'

/** The boards of the workspace. */
export interface ProjectCardData {
  slug: string
  name: string
  acronym: string
  color: string
  type?: string | null
  repo?: string | null
  /** The order of the project on the overview, null when it has none. */
  order?: number | null
  ticketCounts: Record<string, number>
  totalTickets: number
}

/** The colours of a type chip. */
function typeChipStyle(type: string): { background: string; color: string } {
  if (type === 'dev') return { background: 'var(--accent-muted)', color: 'var(--accent-text)' }
  return { background: 'var(--glass-bg-flat)', color: 'var(--text-muted)' }
}

interface ProjectCardProps {
  project: ProjectCardData
  /** The board that is open right now. */
  selected: boolean
  /** The board was picked. */
  onSelect: (slug: string) => void
}

/**
 * The card of a project on the overview.
 *
 * Every card is a drop target of its own: a card that is dropped on another
 * card takes its place in the reading order of the grid. The handle on the
 * card starts the drag.
 */
export function ProjectCard({ project, selected, onSelect }: ProjectCardProps) {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: project.slug,
    data: { type: 'project', slug: project.slug },
  })

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `project:${project.slug}`,
    data: { type: 'project', slug: project.slug },
  })

  const ticketCount = project.totalTickets || 0
  const inProgress = project.ticketCounts?.['in-progress'] || 0
  const blocked = project.ticketCounts?.['blocked'] || 0
  const done = project.ticketCounts?.['done'] || 0

  // The type is a label; a value longer than three characters is trimmed.
  const typeLabel = projectTypeLabel(project.type)
  const isArchived = typeLabel === 'arc'

  return (
    <div ref={setDropRef} className="group">
      <div
        className={`
          glass-card p-5 transition-all duration-200
          ${selected ? 'border-2 border-[var(--accent)]' : 'border border-[var(--border)]'}
          ${isArchived ? 'opacity-70' : ''}
        `}
        style={{
          opacity: isDragging ? 0.5 : 1,
          outline: isOver ? '2px solid var(--accent)' : undefined,
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-3 gap-2">
          {/* The handle starts the drag of the card. */}
          <div
            ref={setDragRef}
            {...attributes}
            {...listeners}
            className="flex items-start pt-0.5 cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-secondary)] flex-shrink-0"
            title="Drag to move"
            aria-label={`Move ${project.name}`}
          >
            <GripVertical size={16} />
          </div>
          <Link
            href={`/projects/${project.slug}`}
            onClick={() => onSelect(project.slug)}
            className="flex items-center gap-3 min-w-0 flex-1"
          >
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
            <div className="min-w-0 flex-1">
              <h3 className="text-[16px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {project.name}
              </h3>
              <p
                className="text-[12px] font-mono truncate"
                style={{ color: 'var(--text-muted)' }}
                title={project.slug}
              >
                {project.slug}
              </p>
            </div>
          </Link>
          {/* The right column: the type chip, and below it the edit button */}
          <div className="flex flex-col items-end justify-between gap-1 flex-shrink-0 self-stretch">
            {typeLabel !== null && (
              <span
                className="px-2 py-0.5 rounded-md text-[11px] font-medium flex-shrink-0"
                style={typeChipStyle(typeLabel)}
              >
                {typeLabel}
              </span>
            )}
            <Link
              href={`/docs/${BOARD_ROOT}/${encodeURIComponent(project.slug)}/project.md`}
              className="inline-flex items-center justify-center rounded-lg p-1 transition-colors hover:text-[var(--text-primary)] hover:bg-[var(--nav-item-hover)] flex-shrink-0"
              style={{ color: 'var(--text-muted)' }}
              title={`Edit the metadata of ${project.name}`}
              aria-label={`Edit the metadata of ${project.name}`}
            >
              <Pencil size={13} />
            </Link>
          </div>
        </div>

        {/* The repository of a dev project, above the ticket count */}
        {project.repo && (
          <p
            className="text-[11px] font-mono truncate mb-2"
            style={{ color: 'var(--text-muted)' }}
            title={project.repo}
          >
            {project.repo}
          </p>
        )}

        {/* Stats */}
        <Link
          href={`/projects/${project.slug}`}
          onClick={() => onSelect(project.slug)}
          className="flex items-center gap-4 text-[12px]"
          style={{ color: 'var(--text-muted)' }}
        >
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
        </Link>

        {/* Footer */}
        <div className="flex items-center justify-between mt-3 pt-3 gap-2" style={{ borderTop: '1px solid var(--divider)' }}>
          {/* The pills are a word cloud: they wrap, every row fills the width,
              and the text of a pill never breaks. */}
          <div className="flex flex-wrap gap-2 flex-1 min-w-0">
            {project.ticketCounts && Object.entries(project.ticketCounts).map(([phase, count]) => {
              const isHigh = count > 10
              return (
                <span
                  key={phase}
                  className="px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap flex-grow"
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
          <div className="flex items-center gap-3 flex-shrink-0">
            <Link
              href={`/projects/${project.slug}`}
              onClick={() => onSelect(project.slug)}
              aria-label="Open the board"
            >
              <ArrowRight size={16} className="flex-shrink-0 group-hover:translate-x-1 transition-transform" style={{ color: 'var(--text-muted)' }} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
