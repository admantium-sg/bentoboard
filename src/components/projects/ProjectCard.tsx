'use client'

import { useDraggable, useDroppable } from '@dnd-kit/core'
import Link from 'next/link'
import { ArrowRight, GripVertical, Layers, Pencil } from 'lucide-react'

import { BOARD_ROOT } from '@/lib/board'
import { PHASE_CONFIG } from '@/lib/kanban-phase-config'
import { PHASES } from '@/lib/phases'
import { projectTypeLabel } from '@/lib/project-meta'

export interface ProjectCardData {
  slug: string
  name: string
  acronym: string
  color: string
  type?: string | null
  repo?: string | null
  order?: number | null
  ticketCounts: Record<string, number>
  totalTickets: number
}

const MUTED_COLOR = 'var(--text-muted)'

const SUMMARY_COLORS = {
  'in-progress': MUTED_COLOR,
  'in-review': 'var(--info)',
  'pull-request': 'var(--warning)',
  blocked: 'var(--danger)',
} as const

function typeChipStyle(type: string): { background: string; color: string } {
  if (type === 'dev') return { background: 'var(--accent-muted)', color: 'var(--accent-text)' }
  return { background: 'var(--glass-bg-flat)', color: 'var(--text-muted)' }
}

interface ProjectCardProps {
  project: ProjectCardData
  selected: boolean
  onSelect: (slug: string) => void
}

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
  const summaryCounts = (Object.keys(SUMMARY_COLORS) as (keyof typeof SUMMARY_COLORS)[])
    .map((phase) => {
      const count = project.ticketCounts?.[phase] || 0
      return {
        phase,
        label: PHASE_CONFIG[phase].label.toLowerCase(),
        color: count > 0 ? SUMMARY_COLORS[phase] : MUTED_COLOR,
        count,
      }
    })
  const pillPhases = PHASES.filter((phase) => !(phase in SUMMARY_COLORS))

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
        <div className="flex items-center justify-between mb-3 gap-2">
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

        {project.repo && (
          <p
            className="text-[11px] font-mono truncate mb-2"
            style={{ color: 'var(--text-muted)' }}
            title={project.repo}
          >
            {project.repo}
          </p>
        )}

        <Link
          href={`/projects/${project.slug}`}
          onClick={() => onSelect(project.slug)}
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] min-w-0 overflow-hidden"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="whitespace-nowrap flex-shrink-0">{ticketCount} tickets</span>
          {summaryCounts.map((item) => (
            <span key={item.phase} className="flex items-center gap-1">
              <span className="flex-shrink-0">•</span>
              <span className="whitespace-nowrap" style={{ color: item.color }}>
                {item.count} {item.label}
              </span>
            </span>
          ))}
        </Link>

        <div className="flex items-center justify-between mt-3 pt-3 gap-2" style={{ borderTop: '1px solid var(--divider)' }}>
          <div className="flex flex-wrap gap-2 flex-1 min-w-0">
            {pillPhases.map((phase) => {
              const count = project.ticketCounts?.[phase] || 0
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
