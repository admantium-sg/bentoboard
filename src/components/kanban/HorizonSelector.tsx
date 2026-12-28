'use client'

import { useEffect, useState } from 'react'

export const ALL_HORIZONS = '*'

interface HorizonSelectorProps {
  value: string
  onChange: (horizon: string) => void
}

async function loadHorizonNames(): Promise<string[]> {
  const res = await fetch('/api/kanban/horizons')
  if (!res.ok) throw new Error('Failed to fetch the horizons')
  const data = await res.json()
  const horizons = (data.horizons || []) as Array<{ name?: unknown }>
  return horizons
    .map((horizon) => horizon.name)
    .filter((name): name is string => typeof name === 'string')
}

export function HorizonSelector({ value, onChange }: HorizonSelectorProps) {
  const [horizons, setHorizons] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const names = await loadHorizonNames()
        if (!cancelled) setHorizons(names)
      } catch {
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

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
