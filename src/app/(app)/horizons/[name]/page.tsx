'use client'

import { useParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

import { PageHeader } from '@/components/ui/PageHeader'
import { HorizonBoard } from '@/components/kanban/HorizonBoard'

/**
 * The board of a horizon.
 *
 * A horizon crosses the boards: the lanes of this board hold the tickets of
 * every project that carry the horizon, and the card of a ticket names its
 * project.
 */
export default function HorizonBoardPage() {
  const params = useParams()
  const name = Array.isArray(params.name) ? params.name[0] : (params.name as string)

  return (
    <div className="animate-fade-in max-w-full">
      <PageHeader
        title={name}
        description="The tickets of every project that carry this horizon"
        actions={
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 text-[13px] hover:underline"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft size={14} />
            Projects
          </Link>
        }
      />

      <HorizonBoard name={name} />
    </div>
  )
}
