import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GET } from '../app/api/health/route'
import { APP_NAME, readVersion } from '../lib/version'
import { proxy } from '../proxy'


const ENV_KEYS = [
  'BENTOBOARD_APP_ORIGIN',
  'BENTOBOARD_GITHUB_CLIENT_ID',
  'BENTOBOARD_GITHUB_CLIENT_SECRET',
  'BENTOBOARD_ROOT_DIR',
]

let savedEnv: Record<string, string | undefined>

beforeAll(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))
  process.env.BENTOBOARD_APP_ORIGIN = 'https://bentoboard.example'
  process.env.BENTOBOARD_GITHUB_CLIENT_ID = 'github-client'
  process.env.BENTOBOARD_GITHUB_CLIENT_SECRET = 'github-secret'
  process.env.BENTOBOARD_ROOT_DIR = '/tmp/bentoboard-health-test'
})

afterAll(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('the health of the deployment', () => {
  it('answers with the build of the app', async () => {
    const response = await GET()

    expect(response.status).toBe(200)
    const body = await response.json()
    const { version, commit } = readVersion()
    expect(body).toEqual({ application: APP_NAME, version, commit })
  })

  it('names the application', async () => {
    const response = await GET()
    const body = await response.json()

    expect(body.application).toBe('bentoboard')
  })

  it('carries the version and the commit of the version badge', async () => {
    const response = await GET()
    const body = await response.json()
    const { version, commit, label } = readVersion()

    expect(body.version).toBe(version)
    expect(body.commit).toBe(commit)
    expect(label).toContain(version)
    expect(label).toContain(commit)
  })

  it('answers without a session cookie', async () => {
    const request = new NextRequest('http://localhost/api/health')

    expect(proxy(request).status).toBe(200)
    const response = await GET()
    expect(response.status).toBe(200)
  })
})
