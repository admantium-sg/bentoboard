'use client'

import { createContext, useContext, useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

import { splitFrontmatter, type FrontmatterField } from '@/lib/frontmatter'
import { classifyFrontmatterValue, type FrontmatterPart } from '@/lib/frontmatter-values'
import { imageSource } from '@/lib/image-links'
import { remarkHtmlTables } from '@/lib/remark-html-tables'

const REMARK_PLUGINS = [remarkGfm, remarkBreaks, remarkHtmlTables]

const TaskLineContext = createContext<number | null>(null)

const TaskToggleContext = createContext<((line: number) => void) | null>(null)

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

function lineOffset(content: string, body: string): number {
  return content.split('\n').length - body.split('\n').length
}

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

type MarkdownNode = {
  tagName?: string
  children?: MarkdownNode[]
}

function headerCells(node: MarkdownNode | undefined): number {
  const head = node?.children?.find((child) => child.tagName === 'thead')
  const row = head?.children?.find((child) => child.tagName === 'tr')
  return row?.children?.filter((child) => child.tagName === 'th').length ?? 0
}

function hasBodyRow(node: MarkdownNode | undefined): boolean {
  const body = node?.children?.find((child) => child.tagName === 'tbody')
  return (body?.children?.length ?? 0) > 0
}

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
    <img className="markdown-image" src={source} alt={alt} onError={() => setFailed(true)} />
  )
}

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

export function MarkdownView({
  content,
  className,
  documentPath,
  onToggleTask,
}: {
  content: string
  className?: string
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
