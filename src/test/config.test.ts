import { describe, expect, it } from 'vitest'
import { loadConfig } from '../lib/git/config'

function gitLabEnv(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    BENTOBOARD_MODE: 'gitlab',
    BENTOBOARD_GITHUB_CLIENT_ID: 'github-client',
    BENTOBOARD_GITHUB_CLIENT_SECRET: 'github-secret',
    BENTOBOARD_GITLAB_CLIENT_ID: 'gitlab-client',
    BENTOBOARD_GITLAB_CLIENT_SECRET: 'gitlab-secret',
    BENTOBOARD_APP_ORIGIN: 'https://bentoboard.example',
    HOME: '/home/test',
  }
}

describe('loadConfig', () => {
  it('returns local config with a workspace folder', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      BENTOBOARD_MODE: 'local',
      BENTOBOARD_WORKSPACE_FOLDER: '/tmp/ws',
      BENTOBOARD_AUTH_USER: 'admin',
      BENTOBOARD_AUTH_PASSWORD: 'secret',
    })

    expect(config).toEqual({
      kind: 'local',
      workspaceFolder: '/tmp/ws',
      authUser: 'admin',
      authPassword: 'secret',
    })
  })

  it('defaults to local mode when BENTOBOARD_MODE is unset', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      BENTOBOARD_WORKSPACE_FOLDER: '/tmp/ws',
      BENTOBOARD_AUTH_USER: 'admin',
      BENTOBOARD_AUTH_PASSWORD: 'secret',
    })

    expect(config).toMatchObject({ kind: 'local', workspaceFolder: '/tmp/ws' })
  })

  it('names BENTOBOARD_AUTH_USER when local mode has no credentials', () => {
    expect(() => loadConfig({
      NODE_ENV: 'test',
      BENTOBOARD_MODE: 'local',
      BENTOBOARD_WORKSPACE_FOLDER: '/tmp/ws',
    })).toThrow('BENTOBOARD_AUTH_USER')
  })

  it('names BENTOBOARD_AUTH_PASSWORD when local mode has no password', () => {
    expect(() => loadConfig({
      NODE_ENV: 'test',
      BENTOBOARD_MODE: 'local',
      BENTOBOARD_WORKSPACE_FOLDER: '/tmp/ws',
      BENTOBOARD_AUTH_USER: 'admin',
    })).toThrow('BENTOBOARD_AUTH_PASSWORD')
  })

  it('names BENTOBOARD_WORKSPACE_FOLDER when local mode has no folder', () => {
    expect(() => loadConfig({ NODE_ENV: 'test', BENTOBOARD_MODE: 'local' })).toThrow(
      'BENTOBOARD_WORKSPACE_FOLDER'
    )
  })

  it('names BENTOBOARD_GITHUB_CLIENT_ID when gitlab mode omits it', () => {
    const env = gitLabEnv()
    delete env.BENTOBOARD_GITHUB_CLIENT_ID

    expect(() => loadConfig(env)).toThrow('BENTOBOARD_GITHUB_CLIENT_ID')
  })

  it('uses documented defaults for a valid gitlab config', () => {
    expect(loadConfig(gitLabEnv())).toEqual({
      kind: 'gitlab',
      appOrigin: 'https://bentoboard.example',
      githubClientId: 'github-client',
      githubClientSecret: 'github-secret',
      gitlabClientId: 'gitlab-client',
      gitlabClientSecret: 'gitlab-secret',
      gitlabUrl: 'https://gitlab.com',
      stateDir: '/home/test/.bentoboard',
      pushIntervalMs: 300000,
    })
  })

  it('uses explicit gitlab url, state dir and push interval values', () => {
    const config = loadConfig({
      ...gitLabEnv(),
      BENTOBOARD_GITLAB_URL: 'https://gitlab.internal',
      BENTOBOARD_STATE_DIR: '/srv/bentoboard',
      BENTOBOARD_PUSH_INTERVAL_MS: '60000',
    })

    expect(config).toMatchObject({
      kind: 'gitlab',
      gitlabUrl: 'https://gitlab.internal',
      stateDir: '/srv/bentoboard',
      pushIntervalMs: 60000,
    })
  })

  it('uses the default push interval when the value is blank', () => {
    expect(loadConfig({ ...gitLabEnv(), BENTOBOARD_PUSH_INTERVAL_MS: '' })).toMatchObject({
      pushIntervalMs: 300000,
    })
  })

  it('rejects a non-positive push interval', () => {
    expect(() => loadConfig({ ...gitLabEnv(), BENTOBOARD_PUSH_INTERVAL_MS: '0' })).toThrow(
      'BENTOBOARD_PUSH_INTERVAL_MS'
    )
  })

  it('rejects an unknown mode', () => {
    expect(() => loadConfig({ NODE_ENV: 'test', BENTOBOARD_MODE: 'other' })).toThrow('BENTOBOARD_MODE')
  })
})
