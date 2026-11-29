import { describe, expect, it } from 'vitest'
import { loadConfig } from '../lib/git/config'

function githubEnv(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    BENTOBOARD_GITHUB_CLIENT_ID: 'github-client',
    BENTOBOARD_GITHUB_CLIENT_SECRET: 'github-secret',
    BENTOBOARD_APP_ORIGIN: 'https://bentoboard.example',
    BENTOBOARD_ROOT_DIR: '/home/test',
  }
}

describe('loadConfig', () => {
  it('names BENTOBOARD_GITHUB_CLIENT_ID when it is missing', () => {
    const env = githubEnv()
    delete env.BENTOBOARD_GITHUB_CLIENT_ID

    expect(() => loadConfig(env)).toThrow('BENTOBOARD_GITHUB_CLIENT_ID')
  })

  it('names BENTOBOARD_GITHUB_CLIENT_SECRET when it is missing', () => {
    const env = githubEnv()
    delete env.BENTOBOARD_GITHUB_CLIENT_SECRET

    expect(() => loadConfig(env)).toThrow('BENTOBOARD_GITHUB_CLIENT_SECRET')
  })

  it('names BENTOBOARD_ROOT_DIR when the state dir is unset', () => {
    const env = githubEnv()
    delete env.BENTOBOARD_ROOT_DIR

    expect(() => loadConfig(env)).toThrow('BENTOBOARD_ROOT_DIR')
  })

  it('uses documented defaults for a valid config', () => {
    expect(loadConfig(githubEnv())).toEqual({
      kind: 'github',
      appOrigin: 'https://bentoboard.example',
      githubClientId: 'github-client',
      githubClientSecret: 'github-secret',
      stateDir: '/home/test/.bentoboard',
      pushIntervalMs: 300000,
    })
  })

  it('uses explicit state dir and push interval values', () => {
    const config = loadConfig({
      ...githubEnv(),
      BENTOBOARD_STATE_DIR: '/srv/bentoboard',
      BENTOBOARD_PUSH_INTERVAL_MS: '60000',
    })

    expect(config).toMatchObject({
      kind: 'github',
      stateDir: '/srv/bentoboard',
      pushIntervalMs: 60000,
    })
  })

  it('uses the default push interval when the value is blank', () => {
    expect(loadConfig({ ...githubEnv(), BENTOBOARD_PUSH_INTERVAL_MS: '' })).toMatchObject({
      pushIntervalMs: 300000,
    })
  })

  it('rejects a non-positive push interval', () => {
    expect(() => loadConfig({ ...githubEnv(), BENTOBOARD_PUSH_INTERVAL_MS: '0' })).toThrow(
      'BENTOBOARD_PUSH_INTERVAL_MS'
    )
  })
})
