'use client'

import ReactMarkdown from 'react-markdown'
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
 * A markdown file with its frontmatter.
 *
 * The frontmatter is a definition list above the document, separated from it by a
 * fence. A file without frontmatter renders as before. A block that cannot be read
 * is shown as it is, in a monospace card, and the document below it still renders.
 */
export function MarkdownView({ content, className }: { content: string; className?: string }) {
  const { fields, body, raw, error } = splitFrontmatter(content)

  const hasMetadata = fields !== null && fields.length > 0
  const hasRawBlock = raw !== null

  if (!hasMetadata && !hasRawBlock) {
    return (
      <div className={className}>
        <ReactMarkdown remarkPlugins={REMARK_PLUGINS}>{body}</ReactMarkdown>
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
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS}>{body}</ReactMarkdown>
    </div>
  )
}
