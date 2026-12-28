
export type KanbanPhase =
  | 'backlog'
  | 'to-do'
  | 'in-progress'
  | 'in-review'
  | 'pull-request'
  | 'blocked'
  | 'cancelled'
  | 'done'

export type ContentType = 'kanban-ticket' | 'markdown-doc' | 'session-registry' | 'status-file'

export type KanbanCardSize = 'compact' | 'ultra-slim' | 'full'

export interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
  size?: number
  modifiedAt: string
}

export interface KanbanTicket {
  id: string                  
  project: string           
  acronym: string          
  number: number           
  title: string
  description: string
  tasks: TicketTask[]
  acceptanceCriteria: AcceptanceCriterion[]
  questions: string[]
  assumptions: string[]
  priority?: string
  horizon?: string
  metadata: Record<string, string>
  phase: KanbanPhase
  phaseHistory: PhaseHistoryEntry[]
  attempts: AttemptEntry[]
  symbol?: string          
  filePath: string         
  modifiedAt: string
}

export interface TicketTask {
  checked: boolean
  text: string
  line?: number
}

export interface AcceptanceCriterion {
  checked: boolean
  text: string
}

export interface PhaseHistoryEntry {
  phase: KanbanPhase
  date: string
  notes?: string
}

export interface AttemptEntry {
  number: number
  phase: KanbanPhase
  questionBlock: string
  attempts: number
  resolution?: string
}

export interface SessionRegistry {
  startedAt: string
  lastHeartbeat: string
  activeTicket: string | null
  activeBranch: string | null
  phase: KanbanPhase | null
  project: string
}

export interface AgentStatus {
  agent: string
  state: string
  currentTask: string
  progress: string
  blockers: string[]
  inputFiles: string[]
  outputFiles: string[]
  updatedAt: string
}

export interface MarkdownDoc {
  path: string
  title: string
  content?: string
  category: string       
  project: string
  modifiedAt: string
}
