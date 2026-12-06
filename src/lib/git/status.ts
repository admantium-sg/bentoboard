/** The state of the sync of one connected repository. */
export interface SyncStatus {
  repoPath: string
  branch: string
  ahead: number
  lastPushAt: string | null
  /** `reset` means the clone was recreated from the remote after a conflict. */
  lastResult: 'ok' | 'failed' | 'conflict' | 'reset'
  /** What happened, in words. */
  conflict?: string
  /** Why the last push failed, in words. */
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

/** The status of a login is gone — the repository was disconnected. */
export function clearSyncStatus(login: string): void {
  statuses.delete(login)
}

/** The result of a publish, as it is shown in the status line. */
export interface PublishReport {
  outcome: 'ok' | 'conflict' | 'failed' | 'skipped'
  /** The files the remote and the app could not agree on. */
  files?: string[]
  error?: string
}

/**
 * Write the result of a publish into the status of the login.
 * The status of a login that never synced yet is created.
 */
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
