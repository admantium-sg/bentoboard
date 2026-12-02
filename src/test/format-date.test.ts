import { afterEach, describe, expect, it } from 'vitest'

import { formatTimestamp, NO_TIMESTAMP } from '../lib/format-date'

const savedTimezone = process.env.TZ

afterEach(() => {
  if (savedTimezone === undefined) delete process.env.TZ
  else process.env.TZ = savedTimezone
})

describe('formatTimestamp', () => {
  it('renders a winter time with the CET offset', () => {
    expect(formatTimestamp('2026-12-02T18:13:00Z')).toBe('2026-12-02 19:13 CET')
  })

  it('renders a summer time with the CEST offset', () => {
    expect(formatTimestamp('2026-07-01T10:00:00Z')).toBe('2026-07-01 12:00 CEST')
  })

  it('renders the day of the timezone, not the day of the value', () => {
    expect(formatTimestamp('2026-01-15T23:30:00Z')).toBe('2026-01-16 00:30 CET')
  })

  it('does not depend on the timezone of the machine', () => {
    process.env.TZ = 'America/New_York'

    expect(formatTimestamp('2026-12-02T18:13:00Z')).toBe('2026-12-02 19:13 CET')
  })

  it('renders the placeholder for a missing value', () => {
    expect(formatTimestamp(undefined)).toBe(NO_TIMESTAMP)
    expect(formatTimestamp('')).toBe(NO_TIMESTAMP)
  })

  it('renders the placeholder for a value that is not a date', () => {
    expect(formatTimestamp('not a date')).toBe(NO_TIMESTAMP)
  })
})
