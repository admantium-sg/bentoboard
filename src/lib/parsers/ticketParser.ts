import type { AcceptanceCriterion, KanbanTicket, KanbanPhase } from '@/lib/types'
import { isPhase } from '@/lib/phases'
import { splitFrontmatter } from '@/lib/frontmatter'
import { ticketHorizon } from '@/lib/horizon'

export interface ParseResult {
  ticket?: KanbanTicket
  error?: string
}

export interface TicketContext {
  phase?: KanbanPhase
  project?: string
  modifiedAt?: string
}

type Section = 'description' | 'tasks' | 'acceptance-criteria' | 'questions' | 'phase-history' | 'attempts' | 'other'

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
  // The heading of the tasks is the heading of the format. Any other heading
  // — the obsolete `## Tasks from code review` for example — is not a
  // section of the ticket and its lines are not read.
  if (key === 'tasks') return 'tasks'
  if (key.startsWith('acceptance')) return 'acceptance-criteria'
  if (key.includes('questions') || key.includes('assumptions')) return 'questions'
  if (key.startsWith('phase')) return 'phase-history'
  if (key.startsWith('attempts')) return 'attempts'
  return 'other'
}

/**
 * Split a table row into its cells. A pipe that is escaped (`\|`) belongs to
 * the cell and comes back unescaped — the phase route writes a note with an
 * escaped pipe, and the reader has to see the note as it was written.
 */
function splitCells(row: string): string[] {
  const cells: string[] = []
  let cell = ''
  for (let i = 0; i < row.length; i++) {
    const char = row[i]
    if (char === '\\' && row[i + 1] === '|') {
      cell += '|'
      i++
      continue
    }
    if (char === '|') {
      cells.push(cell.trim())
      cell = ''
      continue
    }
    cell += char
  }
  cells.push(cell.trim())
  return cells
}

function tableCells(line: string): string[] | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null
  const cells = splitCells(trimmed)
  // The pipe that opens the row and the pipe that closes it are not cells.
  cells.shift()
  if (cells[cells.length - 1] === '') cells.pop()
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

    // The frontmatter is the only source of the metadata of a ticket: every
    // key of the block is read, and a key of the file outside the block is
    // not read at all.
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
    // The horizon of the ticket is read in one place — the reader of the model
    // of the horizons, so the card of a ticket and the members of a horizon
    // agree on the horizon of a ticket.
    const horizon = ticketHorizon(content) ?? undefined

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
        priority: priorityEntry?.[1] ?? 'medium',
        horizon,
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
