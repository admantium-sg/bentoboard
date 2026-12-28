import type { Root, Table, TableCell, TableRow } from 'mdast'


const HTML_TABLE = /<table\b[^>]*>([\s\S]*?)<\/table>/i
const HTML_ROW = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
const HTML_CELL = /<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/gi

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
}

function cellText(raw: string): string {
  const withoutTags = raw.replace(/<[^>]*>/g, ' ')
  const text = withoutTags.replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity)
  return text.replace(/\s+/g, ' ').trim()
}

function rowsOf(html: string): string[][] {
  const rows: string[][] = []

  for (const row of html.matchAll(HTML_ROW)) {
    const cells: string[] = []
    for (const cell of row[1].matchAll(HTML_CELL)) {
      cells.push(cellText(cell[2]))
    }
    if (cells.length > 0) rows.push(cells)
  }

  return rows
}

export function htmlTable(value: string): Table | null {
  const match = value.match(HTML_TABLE)
  if (!match) return null

  const rows = rowsOf(match[1])
  if (rows.length === 0) return null

  const width = Math.max(...rows.map((row) => row.length))
  const children: TableRow[] = rows.map((row) => ({
    type: 'tableRow',
    children: Array.from({ length: width }, (_, index) => {
      const cell: TableCell = {
        type: 'tableCell',
        children: [{ type: 'text', value: row[index] ?? '' }],
      }
      return cell
    }),
  }))

  return { type: 'table', align: Array.from({ length: width }, () => null), children }
}

function walk(node: { children?: unknown[] }, visit: (node: unknown) => void): void {
  visit(node)
  for (const child of node.children ?? []) {
    walk(child as { children?: unknown[] }, visit)
  }
}

export function remarkHtmlTables() {
  return (tree: Root): void => {
    walk(tree as unknown as { children?: unknown[] }, (node) => {
      const html = node as { type?: string; value?: string }
      if (html.type !== 'html' || typeof html.value !== 'string') return

      const table = htmlTable(html.value)
      if (table === null) return

      Object.assign(html, table)
      delete html.value
    })
  }
}
