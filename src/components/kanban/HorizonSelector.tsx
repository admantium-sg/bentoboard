'use client'

import { useEffect, useState } from 'react'

/**
 * The value of the selector that shows every ticket of the board.
 *
 * The name of a horizon holds letters, digits, a dash or an underscore — no
 * horizon can carry this value. A horizon named `all` is a horizon of its own
 * and can be chosen like every other horizon.
 */
export const ALL_HORIZONS = '*'

interface HorizonSelectorProps {
  /** The horizon that is shown — `ALL_HORIZONS` shows every ticket of the board. */
  value: string
  /** A horizon is chosen. */
  onChange: (horizon: string) => void
}

/**
 * The horizons of the workspace, in the order of the registry.
 */
async function loadHorizonNames(): Promise<string[]> {
  const res = await fetch('/api/kanban/horizons')
  if (!res.ok) throw new Error('Failed to fetch the horizons')
  const data = await res.json()
  const horizons = (data.horizons || []) as Array<{ name?: unknown }>
  return horizons
    .map((horizon) => horizon.name)
    .filter((name): name is string => typeof name === 'string')
}

/**
 * The selector of a horizon inside a board.
 *
 * The board shows every ticket of its project. A chosen horizon narrows the
 * lanes to the tickets of this board that are in it — the horizon of a ticket
 * is the `horizon` key of its frontmatter.
 */
export function HorizonSelector({ value, onChange }: HorizonSelectorProps) {
  const [horizons, setHorizons] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const names = await loadHorizonNames()
        if (!cancelled) setHorizons(names)
      } catch {
        // The board stays as it is: without the list of the horizons the
        // selector shows `all` only.
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  // A horizon that is chosen and no longer exists stays in the list, so the
  // selector does not jump back to `all` under the user. The value that shows
  // every ticket is no horizon of the list — a hand-written registry cannot
  // put it into the list twice.
  const known = horizons.filter((name) => name !== ALL_HORIZONS)
  const names = known.includes(value) || value === ALL_HORIZONS ? known : [value, ...known]

  return (
    <label className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
      <span>Horizon</span>
      <select
        aria-label="Horizon"
        className="input-glass px-2 py-1 text-[13px]"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value={ALL_HORIZONS}>all</option>
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
