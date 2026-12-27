'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  PointerSensor,
} from '@dnd-kit/core'
import { GripVertical, Pencil, Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorPopup, useErrorPopup } from '@/components/ui/ErrorPopup'
import { isValidHorizonName, landsBeforeInList } from '@/lib/horizon'
import { PHASES } from '@/lib/phases'

/** A ticket that belongs to a horizon. */
export interface HorizonTicket {
  id: string
  project: string
  phase: string
  title: string
}

/** A horizon: a named group of tickets that crosses the boards. */
export interface Horizon {
  name: string
  tickets: HorizonTicket[]
}

async function loadHorizons(): Promise<Horizon[]> {
  const res = await fetch('/api/kanban/horizons')
  if (!res.ok) throw new Error('Failed to fetch the horizons')
  const data = await res.json()
  return (data.horizons || []) as Horizon[]
}

/**
 * The lanes of a horizon: one column per phase, in the order of the phases.
 *
 * A ticket of a phase that the board does not know gets a column of its own
 * behind the known phases.
 */
function lanesOf(horizon: Horizon): Array<{ phase: string; tickets: HorizonTicket[] }> {
  const byPhase = new Map<string, HorizonTicket[]>()
  for (const ticket of horizon.tickets) {
    const tickets = byPhase.get(ticket.phase) ?? []
    tickets.push(ticket)
    byPhase.set(ticket.phase, tickets)
  }

  const lanes = PHASES.map((phase) => ({ phase: phase as string, tickets: byPhase.get(phase) ?? [] }))
  const known = PHASES as readonly string[]
  const unknown = [...byPhase.keys()].filter((phase) => !known.includes(phase)).sort()
  for (const phase of unknown) lanes.push({ phase, tickets: byPhase.get(phase) ?? [] })
  return lanes
}

interface HorizonRowProps {
  horizon: Horizon
  /** The horizon is renamed. */
  onRename: (name: string) => void
  /** The horizon is removed. */
  onRemove: (name: string) => void
}

/**
 * One horizon of the workspace: the name on the left, the tickets of the
 * horizon in the lanes of the board, the buttons on the right.
 *
 * The row is a drop target of its own and the handle starts the drag of the
 * row.
 */
function HorizonRow({ horizon, onRename, onRemove }: HorizonRowProps) {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: horizon.name,
    data: { type: 'horizon', name: horizon.name },
  })

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `horizon:${horizon.name}`,
    data: { type: 'horizon', name: horizon.name },
  })

  const lanes = useMemo(() => lanesOf(horizon), [horizon])

  return (
    <div
      ref={setDropRef}
      className="glass-card p-4 flex items-start gap-4 transition-all"
      style={{
        opacity: isDragging ? 0.5 : 1,
        outline: isOver ? '2px solid var(--accent)' : undefined,
      }}
    >
      {/* The name of the horizon and the handle that starts the drag. */}
      <div className="flex items-center gap-2 w-44 shrink-0">
        <div
          ref={setDragRef}
          {...attributes}
          {...listeners}
          className="flex items-start pt-0.5 cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-secondary)] flex-shrink-0"
          title="Drag to move"
          aria-label={`Move ${horizon.name}`}
        >
          <GripVertical size={16} />
        </div>
        <Link
          href={`/horizons/${encodeURIComponent(horizon.name)}`}
          className="text-[15px] font-semibold truncate hover:underline"
          style={{ color: 'var(--text-primary)' }}
          title={horizon.name}
        >
          {horizon.name}
        </Link>
      </div>

      {/* The lanes of the board: the tickets of the horizon, grouped by phase. */}
      <div className="flex-1 min-w-0 overflow-x-auto">
        <div className="flex gap-4 min-w-max">
          {lanes.map((lane) => (
            <div key={lane.phase} className="w-52 shrink-0">
              <div className="text-[11px] font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                {lane.phase}
              </div>
              <div className="space-y-1">
                {lane.tickets.length === 0 ? (
                  <p className="text-[12px]" style={{ color: 'var(--text-muted)', opacity: 0.6 }}>—</p>
                ) : (
                  lane.tickets.map((ticket) => (
                    <Link
                      key={`${ticket.project}/${ticket.id}`}
                      href={`/projects/${ticket.project}/ticket/${ticket.id}`}
                      className="block text-[13px] truncate"
                      title={ticket.title}
                    >
                      <span className="font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {ticket.id}
                      </span>
                      <span style={{ color: 'var(--text-primary)' }}> {ticket.title}</span>
                    </Link>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* The buttons of the row. */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onRename(horizon.name)}
          className="inline-flex items-center justify-center rounded-lg p-1.5 transition-colors hover:text-[var(--text-primary)] hover:bg-[var(--nav-item-hover)]"
          style={{ color: 'var(--text-muted)' }}
          title={`Rename ${horizon.name}`}
          aria-label={`Rename ${horizon.name}`}
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={() => onRemove(horizon.name)}
          className="inline-flex items-center justify-center rounded-lg p-1.5 transition-colors hover:text-[var(--text-primary)] hover:bg-[var(--nav-item-hover)]"
          style={{ color: 'var(--text-muted)' }}
          title={`Remove ${horizon.name}`}
          aria-label={`Remove ${horizon.name}`}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  )
}

/**
 * The horizons of the workspace.
 *
 * The list is read from the registry of the workspace, so the order of the
 * rows survives a reload of the page. Every write is followed by a new read —
 * the list is the truth after the write.
 */
export function HorizonList() {
  const [horizons, setHorizons] = useState<Horizon[] | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [activeName, setActiveName] = useState<string | null>(null)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [isRenameOpen, setIsRenameOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [isRemoveOpen, setIsRemoveOpen] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<string | null>(null)
  const { error, showError, dismissError } = useErrorPopup()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  /** Read the list of the horizons again. */
  const refresh = useCallback(async () => {
    setHorizons(await loadHorizons())
  }, [])

  useEffect(() => {
    let cancelled = false

    async function fetchHorizons() {
      try {
        const list = await loadHorizons()
        if (!cancelled) setHorizons(list)
      } catch (loadError) {
        if (!cancelled) showError(loadError instanceof Error ? loadError.message : 'Failed to fetch the horizons')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    fetchHorizons()
    return () => {
      cancelled = true
    }
  }, [showError])

  /** Write into the registry of the horizons and read the list again. */
  const write = useCallback(async (body: Record<string, unknown>) => {
    const res = await fetch('/api/kanban/horizons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : 'The horizon could not be changed')
    }
    await refresh()
  }, [refresh])

  async function handleCreate() {
    const name = newName.trim()
    if (!isValidHorizonName(name)) return
    setIsBusy(true)
    try {
      await write({ action: 'create', name })
      setIsCreateOpen(false)
      setNewName('')
    } catch (createError) {
      showError(createError instanceof Error ? createError.message : 'The horizon could not be created')
    } finally {
      setIsBusy(false)
    }
  }

  async function handleRename() {
    if (renameTarget === null) return
    const newName = renameValue.trim()
    if (!isValidHorizonName(newName)) return
    setIsBusy(true)
    try {
      await write({ action: 'rename', name: renameTarget, newName })
      setIsRenameOpen(false)
      setRenameTarget(null)
      setRenameValue('')
    } catch (renameError) {
      showError(renameError instanceof Error ? renameError.message : 'The horizon could not be renamed')
    } finally {
      setIsBusy(false)
    }
  }

  async function handleRemove() {
    if (removeTarget === null) return
    setIsBusy(true)
    try {
      await write({ action: 'remove', name: removeTarget })
      setIsRemoveOpen(false)
      setRemoveTarget(null)
    } catch (removeError) {
      showError(removeError instanceof Error ? removeError.message : 'The horizon could not be removed')
    } finally {
      setIsBusy(false)
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const name = event.active.data.current?.name
    if (typeof name === 'string') setActiveName(name)
  }

  /**
   * Put the horizon at another place of the order.
   *
   * The rows are read top to bottom: the row lands before the row it was
   * dropped on when the pointer is above its centre, after it otherwise.
   */
  async function handleDragEnd(event: DragEndEvent) {
    setActiveName(null)
    const { active, over } = event
    if (!over) return

    const name = active.data.current?.name
    const overName = over.data.current?.name
    if (typeof name !== 'string' || typeof overName !== 'string') return
    if (name === overName) return

    // The list without the row that is moved.
    const rest = (horizons ?? []).filter((horizon) => horizon.name !== name)
    const overIndex = rest.findIndex((horizon) => horizon.name === overName)
    if (overIndex < 0) return

    const activeRect = active.rect.current.translated
    const overRect = over.rect
    const landsBefore =
      activeRect !== null &&
      landsBeforeInList({ y: activeRect.top + activeRect.height / 2 }, overRect)
    const targetIndex = landsBefore ? overIndex : overIndex + 1

    setIsBusy(true)
    try {
      await write({ action: 'reorder', name, index: targetIndex })
    } catch (reorderError) {
      showError(reorderError instanceof Error ? reorderError.message : 'The horizon could not be moved')
    } finally {
      setIsBusy(false)
    }
  }

  const createDialog = (
    <Dialog
      isOpen={isCreateOpen}
      onClose={() => setIsCreateOpen(false)}
      title="New Horizon"
      description="A horizon is a group of tickets that crosses the boards"
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="horizon-name" className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Name
          </label>
          <input
            id="horizon-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. week"
            className="input-glass w-full px-3 py-2 text-[14px]"
            autoFocus
          />
          <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Letters, numbers, dashes and underscores.
          </p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={() => setIsCreateOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleCreate}
            loading={isBusy}
            disabled={!isValidHorizonName(newName.trim()) || isBusy}
          >
            Create Horizon
          </Button>
        </div>
      </div>
    </Dialog>
  )

  const renameDialog = (
    <Dialog
      isOpen={isRenameOpen}
      onClose={() => setIsRenameOpen(false)}
      title="Rename Horizon"
      description={renameTarget ?? undefined}
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="horizon-rename" className="block text-[13px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            New name
          </label>
          <input
            id="horizon-rename"
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="input-glass w-full px-3 py-2 text-[14px]"
            autoFocus
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={() => setIsRenameOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleRename}
            loading={isBusy}
            disabled={!isValidHorizonName(renameValue.trim()) || isBusy}
          >
            Rename
          </Button>
        </div>
      </div>
    </Dialog>
  )

  const removeDialog = (
    <Dialog
      isOpen={isRemoveOpen}
      onClose={() => setIsRemoveOpen(false)}
      title="Remove Horizon"
      description="The tickets of the horizon keep their place on the boards — only the group is removed."
    >
      <div className="space-y-4">
        <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          The horizon <span className="font-mono">{removeTarget}</span> is removed from the workspace.
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={() => setIsRemoveOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={handleRemove} loading={isBusy} disabled={isBusy}>
            Remove
          </Button>
        </div>
      </div>
    </Dialog>
  )

  return (
    <div className="mt-8">
      <div className="flex items-center justify-between mb-3 gap-3">
        <div>
          <h2 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            Horizons
          </h2>
          <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
            Groups of tickets that cross the boards.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<Plus size={14} />}
          onClick={() => {
            setNewName('')
            setIsCreateOpen(true)
          }}
          disabled={isBusy}
        >
          New Horizon
        </Button>
      </div>

      {isLoading ? (
        <div className="glass-card p-8 text-center">
          <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-transparent border-t-[var(--accent)]" />
          <p className="mt-3 text-[13px]" style={{ color: 'var(--text-muted)' }}>
            Loading the horizons...
          </p>
        </div>
      ) : horizons !== null && horizons.length === 0 ? (
        <div className="glass-card p-8 text-center">
          <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
            No horizons yet — create the first one.
          </p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="space-y-3">
            {(horizons ?? []).map((horizon) => (
              <HorizonRow
                key={horizon.name}
                horizon={horizon}
                onRename={(name) => {
                  setRenameTarget(name)
                  setRenameValue(name)
                  setIsRenameOpen(true)
                }}
                onRemove={(name) => {
                  setRemoveTarget(name)
                  setIsRemoveOpen(true)
                }}
              />
            ))}
          </div>

          <DragOverlay>
            {activeName !== null ? (
              <div className="glass-card p-4 opacity-90 cursor-grabbing" style={{ transform: 'rotate(3deg)' }}>
                <span className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {activeName}
                </span>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {createDialog}
      {renameDialog}
      {removeDialog}
      <ErrorPopup error={error} onDismiss={dismissError} />
    </div>
  )
}
