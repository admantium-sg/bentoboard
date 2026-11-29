import path from 'node:path'

export interface GitHubConfig {
  kind: 'github'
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

function pushIntervalMs(env: NodeJS.ProcessEnv): number {
  const raw = optional(env, 'BENTOBOARD_PUSH_INTERVAL_MS') ?? '300000'
  const value = Number(raw)
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error('BENTOBOARD_PUSH_INTERVAL_MS must be a positive integer')
  }
  return value
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    kind: 'github',
    appOrigin: required(env, 'BENTOBOARD_APP_ORIGIN'),
    githubClientId: required(env, 'BENTOBOARD_GITHUB_CLIENT_ID'),
    githubClientSecret: required(env, 'BENTOBOARD_GITHUB_CLIENT_SECRET'),
    stateDir: optional(env, 'BENTOBOARD_STATE_DIR') ?? path.join(required(env, 'BENTOBOARD_ROOT_DIR'), '.bentoboard'),
    pushIntervalMs: pushIntervalMs(env),
  }
}
