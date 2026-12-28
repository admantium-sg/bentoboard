'use client'

import { create } from 'zustand'
import { addPhaseHistoryEntry } from './serializers/ticketSerializer'
import type { KanbanTicket, MarkdownDoc, AgentStatus, KanbanPhase, KanbanCardSize } from './types'
import { DEFAULT_KANBAN_CARD_SIZE } from './kanban-card'

export function ticketKey(ticket: Pick<KanbanTicket, 'project' | 'id'>): string {
  return `${ticket.project}/${ticket.id}`
}

interface FilesystemStore {
  projects: Array<{ slug: string; name: string; acronym: string; color: string; type?: string | null; repo?: string | null; order?: number | null; ticketCounts: Record<string, number>; totalTickets: number }>
  setProjects: (projects: Array<{ slug: string; name: string; acronym: string; color: string; type?: string | null; repo?: string | null; order?: number | null; ticketCounts: Record<string, number>; totalTickets: number }>) => void

  tickets: Record<string, KanbanTicket>
  setTickets: (tickets: Record<string, KanbanTicket>) => void
  upsertTicket: (ticket: KanbanTicket) => void
  moveTicketPhase: (key: string, phase: KanbanPhase, notes?: string) => Promise<void>

  docs: MarkdownDoc[]
  setDocs: (docs: MarkdownDoc[]) => void
  upsertDoc: (doc: MarkdownDoc) => void

  agentStatus: AgentStatus[]
  setAgentStatus: (status: AgentStatus[]) => void

  lastPollTime: string
  setLastPollTime: (time: string) => void

  selectedProject: string | null
  setSelectedProject: (project: string | null) => void

  sidebarCollapsed: boolean
  setSidebarCollapsed: (v: boolean) => void

  kanbanCardSize: KanbanCardSize
  setKanbanCardSize: (size: KanbanCardSize) => void
}

export const useBentoStore = create<FilesystemStore>((set, get) => ({
  projects: [],
  setProjects: (projects) => set({ projects }),

  tickets: {},
  setTickets: (tickets) => set({ tickets }),
  upsertTicket: (ticket) => {
    const { tickets } = get()
    set({ tickets: { ...tickets, [ticketKey(ticket)]: ticket } })
  },
  moveTicketPhase: async (key, phase, notes) => {
    const { tickets } = get()
    const ticket = tickets[key]
    if (ticket) {
      set({ tickets: { ...tickets, [key]: addPhaseHistoryEntry(ticket, phase, notes) } })
    }
  },

  docs: [],
  setDocs: (docs) => set({ docs }),
  upsertDoc: (doc) => {
    const { docs } = get()
    const idx = docs.findIndex((d) => d.path === doc.path)
    if (idx >= 0) {
      const next = [...docs]
      next[idx] = doc
      set({ docs: next })
    } else {
      set({ docs: [doc, ...docs] })
    }
  },

  agentStatus: [],
  setAgentStatus: (agentStatus) => set({ agentStatus }),

  lastPollTime: '',
  setLastPollTime: (lastPollTime) => set({ lastPollTime }),

  selectedProject: null,
  setSelectedProject: (selectedProject) => set({ selectedProject }),

  sidebarCollapsed: false,
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

  kanbanCardSize: DEFAULT_KANBAN_CARD_SIZE,
  setKanbanCardSize: (kanbanCardSize) => set({ kanbanCardSize }),
}))
