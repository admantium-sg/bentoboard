import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'

/**
 * A directory the host runs the scripts of a test from.
 *
 * Some hosts mount the temp directory without the permission to run a file from
 * it. A test that needs a script — the recorder of the git calls — fails there
 * for a reason that has nothing to do with the code, so it looks for a
 * directory that runs what it writes.
 *
 * The directory of the state of the app comes first: the app writes its
 * askpass script there and git runs it there, so the host runs scripts from it.
 */
export function scriptDir(): string {
  const candidates = [process.env.BENTOBOARD_STATE_DIR, tmpdir(), homedir()].filter(
    (dir): dir is string => typeof dir === 'string' && dir !== ''
  )

  for (const candidate of candidates) {
    if (runsScripts(candidate)) return candidate
  }

  // No directory of the host runs a script: the test skips itself.
  return ''
}

/** Whether the host runs a script that is written into the directory. */
function runsScripts(dir: string): boolean {
  let probeDir = ''
  try {
    probeDir = mkdtempSync(path.join(dir, 'bentoboard-probe-'))
    const script = path.join(probeDir, 'probe.sh')
    writeFileSync(script, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    chmodSync(script, 0o755)
    execFileSync(script, [], { stdio: 'ignore' })
    return true
  } catch {
    return false
  } finally {
    if (probeDir !== '') rmSync(probeDir, { recursive: true, force: true })
  }
}
