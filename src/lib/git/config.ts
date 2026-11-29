import path from 'node:path'

export interface LocalConfig {
  kind: 'local'
  workspaceFolder: string
  authUser?: string
  authPassword?: string
}

export interface GitHubConfig {
  kind: 'github'
  appOrigin: string
  githubClientId: string
  githubClientSecret: string
  githubUrl: string
  stateDir: string
  pushIntervalMs: number
}

export type AppConfig = LocalConfig | GitHubConfig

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
  const mode = env.BENTOBOARD_MODE ?? 'local'

  if (mode === 'local') {
    const workspaceFolder = required(env, 'BENTOBOARD_WORKSPACE_FOLDER')
    // Local mode serves the workspace over the network, so it always needs credentials.
    const authUser = required(env, 'BENTOBOARD_AUTH_USER')
    const authPassword = required(env, 'BENTOBOARD_AUTH_PASSWORD')

    return {
      kind: 'local',
      workspaceFolder,
      authUser,
      authPassword,
    }
  }

  if (mode === 'github') {
    const githubClientId = required(env, 'BENTOBOARD_GITHUB_CLIENT_ID')
    const githubClientSecret = required(env, 'BENTOBOARD_GITHUB_CLIENT_SECRET')
    const appOrigin = required(env, 'BENTOBOARD_APP_ORIGIN')

    return {
      kind: 'github',
      appOrigin,
      githubClientId,
      githubClientSecret,
      githubUrl: optional(env, 'BENTOBOARD_GITHUB_URL') ?? 'https://api.github.com',
      stateDir: optional(env, 'BENTOBOARD_STATE_DIR') ?? path.join(required(env, 'HOME'), '.bentoboard'),
      pushIntervalMs: pushIntervalMs(env),
    }
  }

  throw new Error(`BENTOBOARD_MODE must be local or github, got "${mode}"`)
}
