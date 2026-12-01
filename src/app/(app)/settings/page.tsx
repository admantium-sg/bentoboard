'use client'

import { useEffect } from 'react'
import { PageHeader } from '@/components/ui/PageHeader'
import { useThemeStore } from '@/lib/theme'
import { useBentoStore } from '@/lib/store'
import { Sun, Moon, TreePine, Sunset, MountainSnow } from 'lucide-react'

interface SectionProps {
  title: string
  children: React.ReactNode
}

function Section({ title, children }: SectionProps) {
  return (
    <div className="glass-card-flat rounded-2xl p-5 mb-4">
      <h2 className="text-[15px] font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h2>
      {children}
    </div>
  )
}

export default function SettingsPage() {
  const { theme, setTheme } = useThemeStore()
  const { projects, setProjects } = useBentoStore()

  useEffect(() => {
    async function fetchProjects() {
      try {
        const res = await fetch('/api/kanban/projects')
        if (!res.ok) throw new Error('Failed to fetch projects')
        const data = await res.json()
        setProjects(data.projects || [])
      } catch (error) {
        console.error('Failed to fetch projects:', error)
      }
    }
    fetchProjects()
  }, [setProjects])

  return (
    <div className="animate-fade-in max-w-2xl">
      <PageHeader title="Settings" description="Configure BentoBoard" />

      <Section title="Projects">
        <div className="space-y-1">
          {projects.map((project) => (
            <div
              key={project.slug}
              className="flex items-center gap-3 px-3 py-2 rounded-xl transition-colors"
              style={{ cursor: 'default' }}
            >
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: project.color }} />
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{project.name}</p>
                <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>{project.slug}</p>
              </div>
            </div>
          ))}
          {projects.length === 0 && (
            <p className="text-[13px] px-3 py-2" style={{ color: 'var(--text-muted)' }}>
              No projects found in the projects folder
            </p>
          )}
        </div>
      </Section>

      <Section title="Appearance">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>Theme</p>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {theme === 'light'    ? 'Light - frosted glass'
               : theme === 'dark'   ? 'Dark - obsidian + yellow'
               : theme === 'forest' ? 'Forest - lush green background'
               : theme === 'desert' ? 'Desert - arid sandstone scene'
               : theme === 'mountain' ? 'Mountain - snow and steel-blue peaks'
               : ''}
            </p>
          </div>
          {/* Five-way picker */}
          <div className="flex items-center gap-1 p-1 rounded-xl" style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border)' }}>
            {([
              { value: 'light',    icon: <Sun         size={13} strokeWidth={2} />, label: 'Light'  },
              { value: 'dark',     icon: <Moon        size={13} strokeWidth={2} />, label: 'Dark'   },
              { value: 'forest',   icon: <TreePine     size={13} strokeWidth={2} />, label: 'Forest'   },
              { value: 'desert',   icon: <Sunset       size={13} strokeWidth={2} />, label: 'Desert'   },
              { value: 'mountain', icon: <MountainSnow size={13} strokeWidth={2} />, label: 'Mountain' },
            ] as const).map((opt) => (
              <button
                key={opt.value}
                onClick={() => setTheme(opt.value)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all duration-150"
                style={{
                  background: theme === opt.value ? 'var(--tab-active-bg)' : 'transparent',
                  color: theme === opt.value ? 'var(--accent-text)' : 'var(--text-muted)',
                }}
              >
                {opt.icon}
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </Section>
    </div>
  )
}
