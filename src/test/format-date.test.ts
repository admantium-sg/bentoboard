import { afterEach, describe, expect, it } from 'vitest'

import { formatBerlinTimestamp, NO_TIMESTAMP } from '../lib/format-date'

const savedTimezone = process.env.TZ

afterEach(() => {
  if (savedTimezone === undefined) delete process.env.TZ
  else process.env.TZ = savedTimezone
})

describe('formatBerlinTimestamp', () => {
  it('renders a winter time with the CET offset', () => {
    expect(formatBerlinTimestamp('2026-12-02T18:13:00Z')).toBe('2026-12-02 19:13 CET')
  })

  it('renders a summer time with the CEST offset', () => {
    expect(formatBerlinTimestamp('2026-07-01T10:00:00Z')).toBe('2026-07-01 12:00 CEST')
  })

  it('renders the day of the timezone, not the day of the value', () => {
    expect(formatBerlinTimestamp('2026-01-15T23:30:00Z')).toBe('2026-01-16 00:30 CET')
  })

  it('does not depend on the timezone of the machine', () => {
    process.env.TZ = 'America/New_York'

    expect(formatBerlinTimestamp('2026-12-02T18:13:00Z')).toBe('2026-12-02 19:13 CET')
  })

  it('renders the placeholder for a missing value', () => {
    expect(formatBerlinTimestamp(undefined)).toBe(NO_TIMESTAMP)
    expect(formatBerlinTimestamp('')).toBe(NO_TIMESTAMP)
  })

  it('renders the placeholder for a value that is not a date', () => {
    expect(formatBerlinTimestamp('not a date')).toBe(NO_TIMESTAMP)
  })
})
