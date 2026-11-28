import { readdir } from 'node:fs/promises'
import path from 'node:path'

import { AuthStore } from './lib/auth/session-store'
import { loadConfig } from './lib/git/config'
import { syncConnection } from './lib/git/sync'

const PUSH_LOOP_FLAG = '__bentoboardPushLoopStarted'

async function syncAll(stateDir: string, store: AuthStore): Promise<void> {
  let logins: string[]
  try {
    const usersDir = path.join(stateDir, 'users')
    logins = (await readdir(usersDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  } catch {
    return
  }

  for (const login of logins) {
    const connection = await store.getConnection(login).catch(() => null)
    if (connection !== null) await syncConnection(connection).catch(() => {})
  }
}

export async function register() {
  // loadConfig throws on a missing required variable, so a misconfigured local
  // deployment fails here at boot instead of serving errors per request.
  const config = loadConfig()
  if (config.kind !== 'gitlab') return
  if (Reflect.get(globalThis, PUSH_LOOP_FLAG) === true) return
  Reflect.set(globalThis, PUSH_LOOP_FLAG, true)

  const store = new AuthStore(config.stateDir)
  await syncAll(config.stateDir, store)

  setInterval(() => {
    void syncAll(config.stateDir, store)
  }, config.pushIntervalMs)
}
