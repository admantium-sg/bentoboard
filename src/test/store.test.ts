import { describe, it, expect, beforeEach } from 'vitest'
import { useBentoStore } from '../lib/store'

describe('store.ts', () => {
  // Reset store before each test
  beforeEach(() => {
    useBentoStore.setState({
      projects: [],
      tickets: {},
      docs: [],
      agentStatus: [],
      selectedProject: null,
      sidebarCollapsed: false,
    })
  })

  describe('projects state', () => {
    it('should set projects', () => {
      const projects = [{ slug: 'test', name: 'Test', acronym: 'TST', color: '#3B82F6', ticketCounts: {}, totalTickets: 0 }]
      useBentoStore.getState().setProjects(projects)
      expect(useBentoStore.getState().projects).toEqual(projects)
    })
  })

  describe('tickets state', () => {
    it('should set tickets', () => {
      const tickets = {
        'test/TEST-001': {
          id: 'TEST-001',
          project: 'test',
          acronym: 'TEST',
          number: 1,
          title: 'Test',
          description: '',
          tasks: [],
          acceptanceCriteria: [],
          questions: [],
          assumptions: [],
          metadata: {},
          phase: 'backlog' as const,
          phaseHistory: [],
          attempts: [],
          filePath: '/test/TEST-001-test.md',
          modifiedAt: '2026-05-03T12:00:00Z',
        }
      }
      useBentoStore.getState().setTickets(tickets)
      expect(useBentoStore.getState().tickets['test/TEST-001']).toBeDefined()
    })

    it('should upsert ticket', () => {
      const ticket = {
        id: 'TEST-002',
        project: 'test',
        acronym: 'TEST',
        number: 2,
        title: 'Test 2',
        description: '',
        tasks: [],
        acceptanceCriteria: [],
        questions: [],
        assumptions: [],
        metadata: {},
        phase: 'backlog' as const,
        phaseHistory: [],
        attempts: [],
        filePath: '/test/TEST-002-test.md',
        modifiedAt: '2026-05-03T12:00:00Z',
      }
      useBentoStore.getState().upsertTicket(ticket)
      expect(useBentoStore.getState().tickets['test/TEST-002']).toEqual(ticket)
    })

    it('should put the newest phase first in local history', async () => {
      const ticket = {
        id: 'TEST-003',
        project: 'test',
        acronym: 'TEST',
        number: 3,
        title: 'Test 3',
        description: '',
        tasks: [],
        acceptanceCriteria: [],
        questions: [],
        assumptions: [],
        metadata: {},
        phase: 'backlog' as const,
        phaseHistory: [{ phase: 'backlog' as const, date: '2026-05-03 12:00:00' }],
        attempts: [],
        filePath: '/test/TEST-003-test.md',
        modifiedAt: '2026-05-03T12:00:00Z',
      }
      useBentoStore.getState().upsertTicket(ticket)

      await useBentoStore.getState().moveTicketPhase('test/TEST-003', 'to-do')

      expect(useBentoStore.getState().tickets['test/TEST-003'].phaseHistory[0].phase).toBe('to-do')
    })
  })

  describe('docs state', () => {
    it('should set docs', () => {
      const docs = [{ path: 'test.md', title: 'Test', content: 'Content', category: 'research', project: 'test', modifiedAt: '2026-05-03T12:00:00Z' }]
      useBentoStore.getState().setDocs(docs)
      expect(useBentoStore.getState().docs).toEqual(docs)
    })

    it('should upsert doc', () => {
      const doc = { path: 'test.md', title: 'Test', content: 'Content', category: 'research', project: 'test', modifiedAt: '2026-05-03T12:00:00Z' }
      useBentoStore.getState().upsertDoc(doc)
      expect(useBentoStore.getState().docs[0]).toEqual(doc)
    })

    it('should replace a doc with the same path', () => {
      const doc = { path: 'test.md', title: 'Test', content: 'Content', category: 'research', project: 'test', modifiedAt: '2026-05-03T12:00:00Z' }
      useBentoStore.getState().upsertDoc(doc)
      useBentoStore.getState().upsertDoc({ ...doc, content: 'Updated content' })
      expect(useBentoStore.getState().docs).toHaveLength(1)
      expect(useBentoStore.getState().docs[0].content).toBe('Updated content')
    })
  })

  describe('UI state', () => {
    it('should set selected project', () => {
      useBentoStore.getState().setSelectedProject('test-project')
      expect(useBentoStore.getState().selectedProject).toBe('test-project')
    })

    it('should toggle sidebar', () => {
      expect(useBentoStore.getState().sidebarCollapsed).toBe(false)
      useBentoStore.getState().setSidebarCollapsed(true)
      expect(useBentoStore.getState().sidebarCollapsed).toBe(true)
    })
  })
})
