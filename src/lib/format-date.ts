/**
 * Format a timestamp for the views.
 *
 * The server sends UTC (ISO 8601). The rendering is the only place that
 * converts, so the offset in the label tells the reader whether the time is
 * CET (winter) or CEST (summer).
 */

const BERLIN = 'Europe/Berlin'

/** The placeholder for a timestamp that is missing or not readable. */
export const NO_TIMESTAMP = '—'

type DatePart = 'year' | 'month' | 'day' | 'hour' | 'minute' | 'timeZoneName'

/**
 * Format an ISO timestamp in Berlin local time as `2026-12-02 19:13 CET`.
 *
 * The timezone is spelled out, so the result does not depend on the
 * timezone of the browser that renders it. A missing or broken value
 * renders as the placeholder.
 */
export function formatBerlinTimestamp(iso: string | undefined): string {
  if (iso === undefined || iso.trim() === '') return NO_TIMESTAMP

  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return NO_TIMESTAMP

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: BERLIN,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  }).formatToParts(date)

  const part = (type: DatePart): string =>
    parts.find((entry) => entry.type === type)?.value ?? ''

  const time = `${part('hour')}:${part('minute')}`
  return `${part('year')}-${part('month')}-${part('day')} ${time} ${part('timeZoneName')}`.trim()
}
