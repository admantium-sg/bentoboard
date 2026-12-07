import path from 'node:path'

export interface GitHubConfig {
  appOrigin: string
  githubClientId: string
  githubClientSecret: string
  stateDir: string
  pushIntervalMs: number
}

export type AppConfig = GitHubConfig

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]
  if (value === undefined || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function optional(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]
  return value === undefined || value.trim() === '' ? undefined : value
}

/**
 * The variables of the removed local mode and what replaced them.
 * A deployment that still carries them fails with the hint instead of a
 * missing variable that never names the removal.
 */
const LEGACY_VARIABLES: { name: string; replacement: string }[] = [
  { name: 'BENTOBOARD_WORKSPACE_FOLDER', replacement: 'BENTOBOARD_ROOT_DIR' },
  { name: 'NEXT_PUBLIC_BENTOBOARD_WORKSPACE_FOLDER', replacement: 'BENTOBOARD_ROOT_DIR' },
]

function rejectLegacyVariables(env: NodeJS.ProcessEnv): void {
  const found = LEGACY_VARIABLES.filter(({ name }) => optional(env, name) !== undefined)
  if (found.length === 0) return
  const details = found
    .map(({ name, replacement }) => `  ${name} → set ${replacement} instead (${replacement} is the workspace root)`)
    .join('\n')
  throw new Error(
    'The local workspace mode was removed. These environment variables are no longer read:\n' +
      `${details}\n` +
      'Remove them and set BENTOBOARD_ROOT_DIR to the folder that holds the workspace.',
  )
}

function pushIntervalMs(env: NodeJS.ProcessEnv): number {
  const raw = optional(env, 'BENTOBOARD_PUSH_INTERVAL_MS') ?? '60000'
  const value = Number(raw)
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error('BENTOBOARD_PUSH_INTERVAL_MS must be a positive integer')
  }
  return value
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  rejectLegacyVariables(env)
  return {
    appOrigin: required(env, 'BENTOBOARD_APP_ORIGIN'),
    githubClientId: required(env, 'BENTOBOARD_GITHUB_CLIENT_ID'),
    githubClientSecret: required(env, 'BENTOBOARD_GITHUB_CLIENT_SECRET'),
    stateDir: optional(env, 'BENTOBOARD_STATE_DIR') ?? path.join(required(env, 'BENTOBOARD_ROOT_DIR'), '.bentoboard'),
    pushIntervalMs: pushIntervalMs(env),
  }
}
