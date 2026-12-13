'use client'

import { create } from 'zustand'
import { addPhaseHistoryEntry } from './serializers/ticketSerializer'
import type { KanbanTicket, MarkdownDoc, AgentStatus, KanbanPhase, KanbanCardSize } from './types'
import { DEFAULT_KANBAN_CARD_SIZE } from './kanban-card'

export function ticketKey(ticket: Pick<KanbanTicket, 'project' | 'id'>): string {
  return `${ticket.project}/${ticket.id}`
}

interface FilesystemStore {
  // Projects
  projects: Array<{ slug: string; name: string; acronym: string; color: string; type?: string | null; repo?: string | null; order?: number | null; ticketCounts: Record<string, number>; totalTickets: number }>
  setProjects: (projects: Array<{ slug: string; name: string; acronym: string; color: string; type?: string | null; repo?: string | null; order?: number | null; ticketCounts: Record<string, number>; totalTickets: number }>) => void

  // Tickets (indexed by project/id for O(1) lookup)
  tickets: Record<string, KanbanTicket>
  setTickets: (tickets: Record<string, KanbanTicket>) => void
  upsertTicket: (ticket: KanbanTicket) => void
  moveTicketPhase: (key: string, phase: KanbanPhase, notes?: string) => Promise<void>

  // Docs
  docs: MarkdownDoc[]
  setDocs: (docs: MarkdownDoc[]) => void
  upsertDoc: (doc: MarkdownDoc) => void

  // Agent Status
  agentStatus: AgentStatus[]
  setAgentStatus: (status: AgentStatus[]) => void

  // File Watcher
  lastPollTime: string
  setLastPollTime: (time: string) => void

  // UI State
  selectedProject: string | null
  setSelectedProject: (project: string | null) => void

  // Sidebar
  sidebarCollapsed: boolean
  setSidebarCollapsed: (v: boolean) => void

  // Kanban
  kanbanCardSize: KanbanCardSize
  setKanbanCardSize: (size: KanbanCardSize) => void
}

export const useBentoStore = create<FilesystemStore>((set, get) => ({
  // Projects
  projects: [],
  setProjects: (projects) => set({ projects }),

  // Tickets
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

  // Docs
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

  // Agent Status
  agentStatus: [],
  setAgentStatus: (agentStatus) => set({ agentStatus }),

  // File Watcher
  lastPollTime: '',
  setLastPollTime: (lastPollTime) => set({ lastPollTime }),

  // UI State
  selectedProject: null,
  setSelectedProject: (selectedProject) => set({ selectedProject }),

  // Sidebar
  sidebarCollapsed: false,
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

  // Kanban
  kanbanCardSize: DEFAULT_KANBAN_CARD_SIZE,
  setKanbanCardSize: (kanbanCardSize) => set({ kanbanCardSize }),
}))
