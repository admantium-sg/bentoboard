
const BERLIN = 'Europe/Berlin'

export const NO_TIMESTAMP = '—'

type DatePart = 'year' | 'month' | 'day' | 'hour' | 'minute' | 'timeZoneName'

export function formatTimestamp(iso: string | undefined): string {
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
