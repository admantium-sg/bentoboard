import { formatDistanceToNow, format, isToday, isYesterday } from 'date-fns'

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ')
}

export function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString)
  if (isNaN(date.getTime())) {
    return 'Unknown'
  }
  if (isToday(date)) {
    return formatDistanceToNow(date, { addSuffix: true })
  }
  if (isYesterday(date)) {
    return 'Yesterday'
  }
  return format(date, 'MMM d')
}

export function getDocPreview(content?: string, maxLength = 120): string {
  if (!content) return ''
  const line = content.slice(0, 2048).split('\n').find((value) => {
    const trimmed = value.trim()
    return trimmed.length > 0 && !trimmed.startsWith('#')
  })
  return line?.trim().slice(0, maxLength) ?? ''
}

export async function deletePaths(paths: string[], request: typeof fetch = fetch): Promise<void> {
  for (const path of paths) {
    const res = await request('/api/fs/delete', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    })

    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || 'Failed to delete item')
    }
  }
}

