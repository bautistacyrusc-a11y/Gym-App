import { expect, it } from 'vitest'
import { nextMonth } from '../../shared/membership.ts'
import { readPlus } from '../../src/lib/plus.ts'
import { transition, localBilling } from '../../worker/sandbox-state.ts'

it('clamps a monthly preview at month end including leap years', () => {
  expect(nextMonth(Date.parse('2028-01-31T17:30:00Z'))).toBe('2028-02-29T17:30:00.000Z')
  expect(nextMonth(Date.parse('2026-12-31T17:30:00Z'))).toBe('2027-01-31T17:30:00.000Z')
})
it('preserves the remainder of a canceled membership and expires at the exact instant', () => {
  const now = Date.parse('2026-12-30T00:00:00Z')
  const trialEnd = new Date(now - 1000).toISOString()
  const active = transition({ status: 'pending', revision: 1, trialEnd, paidUntil: null }, 'approve', now)!
  const ending = transition(active, 'cancel', now)!
  const end = Date.parse(ending.paidUntil!)
  const answer = { on: true, until: trialEnd, sandbox: ending }
  expect(readPlus(answer, end - 1).has).toBe(true)
  expect(readPlus(answer, end)).toMatchObject({ has: false, sandbox: { status: 'expired' } })
  expect(transition(ending, 'renew', now)).toBeNull()
  expect(transition(ending, 'checkout', end - 1)).toBeNull()
  expect(transition(ending, 'checkout', end)?.status).toBe('pending')
})
it('never enables test billing for deployed origins or the production flag', () => {
  const request = (host: string) => new Request('https://' + host + '/api/plus/sandbox', { headers: { cookie: 'plus=on' } })
  const env = { PLUS: 'test', GOOGLE_CLIENT_ID: 'local-client' }
  expect(localBilling(request('localhost'), env)).toBe(true)
  expect(localBilling(request('example.com'), env)).toBe(false)
  expect(localBilling(request('localhost'), { ...env, PLUS: 'on' })).toBe(false)
  expect(localBilling(request('localhost'), { ...env, GOOGLE_CLIENT_ID: 'other' })).toBe(false)
})
