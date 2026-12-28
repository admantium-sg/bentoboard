import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'

export function scriptDir(): string {
  const candidates = [process.env.BENTOBOARD_STATE_DIR, tmpdir(), homedir()].filter(
    (dir): dir is string => typeof dir === 'string' && dir !== ''
  )

  for (const candidate of candidates) {
    if (runsScripts(candidate)) return candidate
  }

  return ''
}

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
