'use client'

import { createContext, useContext } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

import { splitFrontmatter, type FrontmatterField } from '@/lib/frontmatter'

/**
 * The plugins of the markdown pipeline.
 *
 * `remark-breaks` turns every soft break into a line break: a single newline in the file ends
 * the line. The files in the workspace are written one line per logical line — a block of
 * labels, a list of findings — so the soft break rule of CommonMark would run them together
 * into one paragraph. A file whose prose is hard-wrapped across several lines shows a break at
 * every wrapped line; that is the trade-off of the rule, and it is the same everywhere.
 */
const REMARK_PLUGINS = [remarkGfm, remarkBreaks]

/**
 * The line of the file a list item stands on.
 *
 * The context carries the line of the item that is rendered — the task list
 * of the document reads it to find the line its checkbox belongs to. `null` is
 * the value outside of a list item.
 */
const TaskLineContext = createContext<number | null>(null)

/**
 * The click of a checkbox.
 *
 * The callback is given to the box of the task through the context: the box
 * itself stays a stable component, so a click never remounts it.
 */
const TaskToggleContext = createContext<((line: number) => void) | null>(null)

/**
 * The metadata of a markdown file, shown above the document.
 *
 * The fields are a list of key/value rows. A value that is not a string is shown as
 * JSON, so a nested object stays on one line.
 */
function MetadataList({ fields }: { fields: FrontmatterField[] }) {
  return (
    <dl className="frontmatter-list">
      {fields.map((field) => (
        <div key={field.key} className="frontmatter-row">
          <dt className="frontmatter-key">{field.key}</dt>
          <dd className="frontmatter-value">{formatValue(field.value)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A string stays as it is, everything else becomes JSON. */
function formatValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/**
 * The number of lines in front of the body of the document.
 *
 * The frontmatter is cut out of the file before it is parsed, so the line of
 * the parser is the line of the body. The offset gives the line of the file
 * again — the click of a checkbox has to land in the file, not in the body.
 */
function lineOffset(content: string, body: string): number {
  return content.split('\n').length - body.split('\n').length
}

/**
 * The box of a task item.
 *
 * The markdown pipeline draws the box of a task as a picture of a checkbox:
 * `disabled`, nothing more. This one is a control — a click reports the line of
 * the task, the document writes the file and the view shows the new state.
 */
function TaskCheckbox({ checked = false }: { checked?: boolean }) {
  const line = useContext(TaskLineContext)
  const onToggleTask = useContext(TaskToggleContext)
  const label = checked ? 'Mark the task as open' : 'Mark the task as done'

  return (
    <input
      type="checkbox"
      checked={checked}
      title={label}
      aria-label={label}
      onChange={() => {
        if (line !== null && onToggleTask !== null) onToggleTask(line)
      }}
    />
  )
}

/**
 * The components of the markdown pipeline with a live task list.
 *
 * The box of a task item is a control: a click reports the line of the item,
 * the document writes the file and the view shows the new state. The rest of
 * the markdown is rendered as before.
 */
function taskComponents(onToggleTask: (line: number) => void, offset: number): Components {
  return {
    li: ({ node, children, ...rest }) => {
      const line = node?.position?.start?.line
      return (
        <li {...rest}>
          <TaskToggleContext.Provider value={onToggleTask}>
            <TaskLineContext.Provider value={line === undefined ? null : line + offset}>
              {children}
            </TaskLineContext.Provider>
          </TaskToggleContext.Provider>
        </li>
      )
    },
    input: TaskCheckbox,
  }
}

/**
 * A markdown file with its frontmatter.
 *
 * The frontmatter is a definition list above the document, separated from it by a
 * fence. A file without frontmatter renders as before. A block that cannot be read
 * is shown as it is, in a monospace card, and the document below it still renders.
 *
 * `onToggleTask` makes the task list of the document live: the callback gets the
 * line of the item whose checkbox was clicked. Without it the boxes stay what
 * the markdown pipeline draws them as — a picture of a checkbox.
 */
export function MarkdownView({
  content,
  className,
  onToggleTask,
}: {
  content: string
  className?: string
  onToggleTask?: (line: number) => void
}) {
  const { fields, body, raw, error } = splitFrontmatter(content)

  const hasMetadata = fields !== null && fields.length > 0
  const hasRawBlock = raw !== null
  const components = onToggleTask === undefined ? undefined : taskComponents(onToggleTask, lineOffset(content, body))

  if (!hasMetadata && !hasRawBlock) {
    return (
      <div className={className}>
        <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>{body}</ReactMarkdown>
      </div>
    )
  }

  return (
    <div className={className}>
      {hasMetadata && <MetadataList fields={fields} />}
      {hasRawBlock && (
        <div className="frontmatter-raw">
          {error !== null && (
            <p className="frontmatter-raw-note" style={{ color: 'var(--text-muted)' }}>
              The frontmatter could not be read: {error}
            </p>
          )}
          <pre className="frontmatter-raw-code">{raw}</pre>
        </div>
      )}
      <div className="frontmatter-fence" role="separator" aria-label="Document" />
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>{body}</ReactMarkdown>
    </div>
  )
}
