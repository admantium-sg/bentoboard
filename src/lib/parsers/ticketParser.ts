import type { AcceptanceCriterion, KanbanTicket, KanbanPhase } from '@/lib/types'
import { isPhase } from '@/lib/phases'
import { splitFrontmatter } from '@/lib/frontmatter'

export interface ParseResult {
  ticket?: KanbanTicket
  error?: string
}

export interface TicketContext {
  phase?: KanbanPhase
  project?: string
  modifiedAt?: string
}

type Section = 'description' | 'tasks' | 'review-tasks' | 'acceptance-criteria' | 'questions' | 'metadata' | 'phase-history' | 'attempts' | 'other'

export interface TicketName {
  id: string
  acronym: string
  number: number
  symbol?: string
  slugTitle: string
}

const TICKET_NAME = /^([A-Z]+)-(\d+)(?:-(.*))?$/
const SYMBOL = /^([⏳⏸❌])-(.*)$/

/**
 * The value of a frontmatter field as a string.
 * A field without a value gives `null` — an empty field fills nothing.
 */
function frontmatterValue(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed === '' ? null : trimmed
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return null
}

/**
 * Read a ticket id, acronym and number from a file name.
 * Returns null when the name is not a ticket, so stray files can be skipped.
 */
export function parseTicketName(filename: string): TicketName | null {
  const name = filename.replace(/\.md$/, '')
  const match = name.match(TICKET_NAME)
  if (match === null) return null

  const [, acronym, digits, rest = ''] = match
  const symbolMatch = rest.match(SYMBOL)

  return {
    id: `${acronym}-${digits}`,
    acronym,
    number: Number.parseInt(digits, 10),
    ...(symbolMatch === null ? {} : { symbol: symbolMatch[1] }),
    slugTitle: (symbolMatch === null ? rest : symbolMatch[2]).replace(/-/g, ' '),
  }
}

export function isTicketFilename(filename: string): boolean {
  return parseTicketName(filename) !== null
}

export function ticketIdFromFilename(filename: string): string | null {
  return parseTicketName(filename)?.id ?? null
}

function sectionFromHeading(heading: string): Section {
  const key = heading.trim().toLowerCase().replace(/&/g, 'and').replace(/[_\s]+/g, '-')
  if (key.startsWith('description')) return 'description'
  // The old review section is a section of its own: its findings are not the
  // tasks of the ticket, so a finding that sits in both places is counted once.
  if (key.startsWith('tasks-from-code-review')) return 'review-tasks'
  if (key.startsWith('tasks')) return 'tasks'
  if (key.startsWith('acceptance')) return 'acceptance-criteria'
  if (key.includes('questions') || key.includes('assumptions')) return 'questions'
  if (key.startsWith('metadata')) return 'metadata'
  if (key.startsWith('phase')) return 'phase-history'
  if (key.startsWith('attempts')) return 'attempts'
  return 'other'
}

function tableCells(line: string): string[] | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null
  const cells = trimmed.slice(1, -1).split('|').map((cell) => cell.trim())
  if (cells.every((cell) => /^:?-+:?$/.test(cell))) return null
  return cells
}

function checkboxText(line: string): { checked: boolean; text: string } | null {
  const match = line.match(/^-\s*\[([ xX])\]\s*(.+)$/)
  return match ? { checked: match[1].toLowerCase() === 'x', text: match[2].trim() } : null
}

/**
 * Parse a kanban ticket into its visible sections.
 * Padded IDs stay padded: DASH-019.md has id DASH-019 and number 19.
 */
export function parseTicketMarkdown(
  content: string,
  filePath: string,
  context: TicketContext = {}
): ParseResult {
  try {
    // The frontmatter is cut out before the title is read: a YAML comment
    // inside the block must not become the title of the ticket.
    const { fields, body } = splitFrontmatter(content)
    const lines = body.split('\n')
    // The frontmatter is cut out of the file before it is parsed, so the line
    // of the body is not the line of the file. The offset gives the line of the
    // file again — the toggle of a task has to land in the file.
    const lineOffset = content.split('\n').length - lines.length
    const meta = parseTicketName(filePath.split('/').pop() ?? '')
    let title = meta?.slugTitle ?? ''
    let section: Section = 'other'
    const descriptionLines: string[] = []
    const tasks: KanbanTicket['tasks'] = []
    const acceptanceCriteria: AcceptanceCriterion[] = []
    const questions: string[] = []
    const assumptions: string[] = []
    const metadata: Record<string, string> = {}
    const sectionMetadata: Record<string, string> = {}
    const phaseHistory: KanbanTicket['phaseHistory'] = []
    const attempts: KanbanTicket['attempts'] = []

    for (let index = 0; index < lines.length; index++) {
      const raw = lines[index]
      if (!raw.startsWith('##')) {
        const heading = raw.match(/^#\s+(.+)$/)
        if (heading) {
          title = heading[1].trim()
          continue
        }
      }

      const sectionHeading = raw.match(/^##\s+(.+)$/)
      if (sectionHeading) {
        section = sectionFromHeading(sectionHeading[1])
        continue
      }

      const line = raw.trim()
      if (!line) continue

      switch (section) {
        case 'description':
          descriptionLines.push(line)
          break
        case 'tasks': {
          const item = checkboxText(line)
          // The line of the file: the toggle of the task flips this line.
          if (item) tasks.push({ checked: item.checked, text: item.text, line: index + 1 + lineOffset })
          break
        }
        case 'review-tasks':
          // The findings of the old section are gone — they live in the
          // `## Tasks` section as bug tasks.
          break
        case 'acceptance-criteria': {
          const item = checkboxText(line)
          if (item) acceptanceCriteria.push({ checked: item.checked, text: item.text })
          else if (line.startsWith('- ')) acceptanceCriteria.push({ checked: false, text: line.slice(2).trim() })
          break
        }
        case 'questions': {
          const item = checkboxText(line)
          if (item) {
            if (item.checked) assumptions.push(item.text)
            else questions.push(item.text)
          } else if (line.startsWith('- ')) {
            questions.push(line.slice(2).trim())
          }
          break
        }
        case 'metadata': {
          const item = line.match(/^-\s*(.+?):\s*(.+)$/)
          if (item) sectionMetadata[item[1].trim()] = item[2].trim()
          break
        }
        case 'phase-history': {
          const cells = tableCells(line)
          if (cells && cells.length >= 2 && isPhase(cells[0])) {
            phaseHistory.push({ phase: cells[0], date: cells[1], notes: cells[2] || undefined })
          }
          break
        }
        case 'attempts': {
          const cells = tableCells(line)
          if (cells && cells.length >= 4 && /^\d+$/.test(cells[0]) && isPhase(cells[1])) {
            attempts.push({
              number: Number.parseInt(cells[0], 10),
              phase: cells[1],
              questionBlock: cells[2],
              attempts: Number.parseInt(cells[3], 10),
              resolution: cells[4] || undefined,
            })
          }
          break
        }
        default:
          break
      }
    }

    // The frontmatter carries the whole metadata of the ticket: every key of
    // the block is read. The `## Metadata` section fills what the frontmatter
    // does not carry — it is the fallback for a repository that was not
    // migrated. The frontmatter wins: the key of the section is replaced, so
    // every value has one source.
    for (const [key, value] of Object.entries(sectionMetadata)) {
      metadata[key] = value
    }
    if (fields !== null) {
      for (const field of fields) {
        const key = field.key.trim()
        if (key === '') continue
        const value = frontmatterValue(field.value)
        if (value === null) continue
        for (const existing of Object.keys(metadata)) {
          if (existing.trim().toLowerCase() === key.toLowerCase()) delete metadata[existing]
        }
        metadata[key] = value
      }
    }

    const priorityEntry = Object.entries(metadata).find(([key]) => key.toLowerCase() === 'priority')

    return {
      ticket: {
        id: meta?.id ?? 'UNKNOWN-0',
        project: context.project ?? 'unknown',
        acronym: meta?.acronym ?? 'UNKNOWN',
        number: meta?.number ?? 0,
        title,
        description: descriptionLines.join('\n'),
        tasks,
        acceptanceCriteria,
        questions,
        assumptions,
        priority: priorityEntry?.[1] ?? 'normal',
        metadata,
        phase: context.phase ?? 'backlog',
        phaseHistory,
        attempts,
        symbol: meta?.symbol,
        filePath,
        modifiedAt: context.modifiedAt ?? new Date().toISOString(),
      },
    }
  } catch (error) {
    return { error: `Failed to parse ticket: ${error}` }
  }
}
