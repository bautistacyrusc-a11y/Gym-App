import { expect, it } from 'vitest'
import { nextAt } from '../../worker/next.ts'

const next = (time: string, zone: string, now: string) => new Date(nextAt(time, zone, Date.parse(now))).toISOString()
it('finds the next time of day in a timezone, also when the clocks change', () => {
  expect(next('08:00', 'Europe/Berlin', '2026-07-01T05:00:00Z')).toBe('2026-07-01T06:00:00.000Z')
  expect(next('08:00', 'Europe/Berlin', '2026-07-01T06:00:00Z')).toBe('2026-07-02T06:00:00.000Z')
  expect(next('07:30:00', 'Asia/Manila', '2026-12-29T23:00:00Z')).toBe('2026-12-29T23:30:00.000Z')
  expect(next('08:00', 'Europe/Berlin', '2026-03-28T10:00:00Z')).toBe('2026-03-29T06:00:00.000Z')
  expect(next('08:00', 'America/New_York', '2026-10-31T13:00:00Z')).toBe('2026-11-01T13:00:00.000Z')
})
