import { readdir } from 'node:fs/promises'
import path from 'node:path'

import { AuthStore } from './lib/auth/session-store'
import { loadConfig } from './lib/git/config'
import { syncConnection } from './lib/git/sync'

const PUSH_LOOP_FLAG = '__bentoboardPushLoopStarted'

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function syncAll(stateDir: string, store: AuthStore): Promise<void> {
  const usersDir = path.join(stateDir, 'users')
  let logins: string[]
  try {
    logins = (await readdir(usersDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  } catch (error) {
    console.error(`git: the users directory ${usersDir} cannot be read: ${message(error)}`)
    return
  }

  for (const login of logins) {
    const connection = await store.getConnection(login).catch(() => null)
    if (connection === null) {
      console.warn(`git: no repository is connected for ${login}`)
      continue
    }
    await syncConnection(connection).catch((error) => {
      console.error(`git: the sync of ${login} failed: ${message(error)}`)
    })
  }
}

export async function register() {
  // loadConfig throws on a missing required variable, so a misconfigured
  // deployment fails here at boot instead of serving errors per request.
  const config = loadConfig()
  if (Reflect.get(globalThis, PUSH_LOOP_FLAG) === true) return
  Reflect.set(globalThis, PUSH_LOOP_FLAG, true)

  const store = new AuthStore(config.stateDir)
  setInterval(() => {
    void syncAll(config.stateDir, store)
  }, config.pushIntervalMs)
  await syncAll(config.stateDir, store)
}
