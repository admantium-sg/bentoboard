'use client'

import { createContext, useContext, useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

import { splitFrontmatter, type FrontmatterField } from '@/lib/frontmatter'
import { classifyFrontmatterValue, type FrontmatterPart } from '@/lib/frontmatter-values'
import { imageSource } from '@/lib/image-links'
import { remarkHtmlTables } from '@/lib/remark-html-tables'

/**
 * The plugins of the markdown pipeline.
 *
 * `remark-breaks` turns every soft break into a line break: a single newline in the file ends
 * the line. The files in the workspace are written one line per logical line — a block of
 * labels, a list of findings — so the soft break rule of CommonMark would run them together
 * into one paragraph. A file whose prose is hard-wrapped across several lines shows a break at
 * every wrapped line; that is the trade-off of the rule, and it is the same everywhere.
 */
const REMARK_PLUGINS = [remarkGfm, remarkBreaks, remarkHtmlTables]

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
 * The fields are a list of key/value rows. Three shapes get their own rendering — a
 * date, a link and a tag. Every other field is the value as it is: a string, JSON when
 * it is not a string, so a nested object stays on one line.
 */
function MetadataList({ fields }: { fields: FrontmatterField[] }) {
  return (
    <dl className="frontmatter-list">
      {fields.map((field) => (
        <div key={field.key} className="frontmatter-row">
          <dt className="frontmatter-key">{field.key}</dt>
          <dd className="frontmatter-value">
            <MetadataValue field={field} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The value of a field.
 *
 * A date shows the parts of the date, a link shows the links of the value, a tag shows
 * the chips. The other fields keep the rendering of today.
 */
function MetadataValue({ field }: { field: FrontmatterField }) {
  const value = classifyFrontmatterValue(field.key, field.value)

  if (value.kind === 'date') {
    return (
      <time className="frontmatter-date" dateTime={value.date}>
        {value.date}
      </time>
    )
  }

  if (value.kind === 'tags') {
    return (
      <span className="frontmatter-tags">
        {value.tags?.map((tag) => (
          <span key={tag} className="frontmatter-tag">
            {tag}
          </span>
        ))}
      </span>
    )
  }

  if (value.kind === 'links') {
    return (
      <span className="frontmatter-links">
        {value.parts?.map((part: FrontmatterPart, index: number) => (
          <LinkPart key={`${part.text}-${index}`} part={part} />
        ))}
      </span>
    )
  }

  return <>{value.text}</>
}

/**
 * One piece of a value that carries links.
 *
 * A URL opens in a new tab, a path inside the workspace opens the document, a ticket
 * reference is a reference — the route of a ticket needs its project, the frontmatter
 * does not carry it.
 */
function LinkPart({ part }: { part: FrontmatterPart }) {
  if (part.kind === 'link' && part.href !== undefined) {
    return (
      <a
        className="frontmatter-link"
        href={part.href}
        {...(part.external ? { target: '_blank', rel: 'noreferrer' } : {})}
      >
        {part.text}
      </a>
    )
  }

  if (part.kind === 'ticket') {
    return (
      <span className="frontmatter-ticket" title={`Ticket ${part.text}`}>
        {part.text}
      </span>
    )
  }

  return <span className="frontmatter-text">{part.text}</span>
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
 * The node of the tree of the markdown pipeline.
 *
 * The shape is structural — an element with a tag name and children — so the
 * module needs no dependency on the tree library.
 */
type MarkdownNode = {
  tagName?: string
  children?: MarkdownNode[]
}

/**
 * The number of the cells of the header of a table.
 *
 * The header of a table is the first row of its head. A table without a head
 * has no cells to count.
 */
function headerCells(node: MarkdownNode | undefined): number {
  const head = node?.children?.find((child) => child.tagName === 'thead')
  const row = head?.children?.find((child) => child.tagName === 'tr')
  return row?.children?.filter((child) => child.tagName === 'th').length ?? 0
}

/**
 * Does the table carry a row of its body?
 *
 * A table of the markdown is written with a header and a separator; the rows of
 * the body follow. A table without a row of its body shows the header alone.
 */
function hasBodyRow(node: MarkdownNode | undefined): boolean {
  const body = node?.children?.find((child) => child.tagName === 'tbody')
  return (body?.children?.length ?? 0) > 0
}

/**
 * The components of the tables.
 *
 * A table scrolls sideways in its own wrapper when it is wider than the text of
 * the document. A table without a row of its body gets one row that carries a
 * dash: the table reads as "nothing here yet" instead of as an empty box. The
 * row is a rendering — the file keeps the table of the template, so the parser
 * of the app reads no attempt out of a ticket that has none.
 */
function tableComponents(): Components {
  return {
    table: ({ node, children, ...rest }) => {
      const cells = headerCells(node as MarkdownNode | undefined)
      const empty = !hasBodyRow(node as MarkdownNode | undefined)

      return (
        <div className="table-scroll">
          <table {...rest}>
            {children}
            {empty && cells > 0 && (
              <tbody>
                <tr className="table-placeholder">
                  {Array.from({ length: cells }, (_, index) => (
                    <td key={index}>-</td>
                  ))}
                </tr>
              </tbody>
            )}
          </table>
        </div>
      )
    },
  }
}

/**
 * A picture of the document.
 *
 * The link of a picture that belongs to the document is relative to it — the browser
 * cannot read that link, so the resolver turns it into the route that serves the file.
 * A picture that is not there shows its alt text instead of an empty box.
 */
function MarkdownImage({
  src,
  alt,
  documentPath,
}: {
  src: string
  alt: string
  documentPath?: string | null
}) {
  const [failed, setFailed] = useState(false)
  const source = imageSource(src, documentPath)

  if (source === null || failed) {
    return <span className="markdown-image-alt">{alt}</span>
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- the picture comes from the raw route of the repository, the image optimizer of Next does not read that route
    <img className="markdown-image" src={source} alt={alt} onError={() => setFailed(true)} />
  )
}

/**
 * The components of the pictures.
 *
 * The pipeline learns the document it renders: the path of the document is what the
 * relative link of a picture is resolved against.
 */
function imageComponents(documentPath?: string | null): Components {
  return {
    img: ({ src, alt }) => (
      <MarkdownImage
        src={typeof src === 'string' ? src : ''}
        alt={alt ?? ''}
        documentPath={documentPath}
      />
    ),
  }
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
 *
 * `documentPath` is the path of the document in the repository. The relative link of
 * a picture is resolved against it, so a picture that belongs to the document is
 * shown.
 */
export function MarkdownView({
  content,
  className,
  documentPath,
  onToggleTask,
}: {
  content: string
  className?: string
  /** The path of the document in the repository — the relative link of a picture is resolved against it. */
  documentPath?: string | null
  onToggleTask?: (line: number) => void
}) {
  const { fields, body, raw, error } = splitFrontmatter(content)

  const hasMetadata = fields !== null && fields.length > 0
  const hasRawBlock = raw !== null
  const components = {
    ...tableComponents(),
    ...imageComponents(documentPath),
    ...(onToggleTask === undefined ? {} : taskComponents(onToggleTask, lineOffset(content, body))),
  }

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
