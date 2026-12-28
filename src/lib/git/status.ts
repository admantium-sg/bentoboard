export interface SyncStatus {
  repoPath: string
  branch: string
  ahead: number
  lastPushAt: string | null
  lastResult: 'ok' | 'failed' | 'conflict' | 'reset'
  conflict?: string
  error?: string
}

const statuses = new Map<string, SyncStatus>()

export function getSyncStatus(login: string): SyncStatus | null {
  return statuses.get(login) ?? null
}

export function setSyncStatus(login: string, status: SyncStatus): SyncStatus {
  statuses.set(login, status)
  return status
}

export function clearSyncStatus(login: string): void {
  statuses.delete(login)
}

export interface PublishReport {
  outcome: 'ok' | 'conflict' | 'failed' | 'skipped'
  files?: string[]
  error?: string
}

export function reportPublish(
  login: string,
  report: PublishReport,
  context: { repoPath: string; branch: string }
): SyncStatus {
  const base: SyncStatus = statuses.get(login) ?? {
    repoPath: context.repoPath,
    branch: context.branch,
    ahead: 0,
    lastPushAt: null,
    lastResult: 'failed',
  }

  if (report.outcome === 'ok') {
    return setSyncStatus(login, {
      ...base,
      ahead: 0,
      lastPushAt: new Date().toISOString(),
      lastResult: 'ok',
      conflict: undefined,
      error: undefined,
    })
  }

  if (report.outcome === 'conflict') {
    const files = report.files ?? []
    return setSyncStatus(login, {
      ...base,
      lastResult: 'reset',
      conflict: `The clone follows the remote, ${files.length} ${files.length === 1 ? 'file' : 'files'} conflicted: ${files.join(', ')}`,
      error: undefined,
    })
  }

  if (report.outcome === 'skipped') return base

  return setSyncStatus(login, {
    ...base,
    lastResult: 'failed',
    error: report.error ?? 'The push failed',
  })
}
