import type { Root, Table, TableCell, TableRow } from 'mdast'

/**
 * A remark plugin that turns the raw HTML tables of a document into tables.
 *
 * The markdown pipeline escapes raw HTML: a `<table>` in a note shows as text.
 * The plugin picks the tables out of the tree and hands them to the pipeline as
 * tables, so a note shows its HTML table with the same lines as every other
 * table. Only the table is read — the rest of the HTML stays as it is.
 *
 * The plugin works on the tree, not on the text: the positions of the nodes
 * around the table stay as they are, so the line of a task keeps its line of
 * the file.
 */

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

/**
 * The text of a cell.
 *
 * The tags of the cell are dropped, the entities are read and the spaces of the
 * cell are folded into one. A pipe stays as it is — the cell is a node of the
 * tree, not a line of markdown, so nothing would end it.
 */
function cellText(raw: string): string {
  const withoutTags = raw.replace(/<[^>]*>/g, ' ')
  const text = withoutTags.replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity)
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * The rows of an HTML table.
 *
 * A table without a row of cells is not a table — it stays as it is.
 */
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

/**
 * The table of an HTML block.
 *
 * The first row of the table is its head, the rows that follow are its body.
 * A table with a single row is a table with a head and no body.
 */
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

/**
 * Walk the tree of the document.
 */
function walk(node: { children?: unknown[] }, visit: (node: unknown) => void): void {
  visit(node)
  for (const child of node.children ?? []) {
    walk(child as { children?: unknown[] }, visit)
  }
}

/**
 * The remark plugin.
 */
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
