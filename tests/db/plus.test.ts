import { expect, it } from 'vitest'
import { newUser, send } from './setup.ts'

it('starts one trial of 14 days for each account', async () => {
  const [a, b] = await Promise.all([newUser(), newUser()])
  const on = { cookie: `${a.cookie}; plus=on` }
  // Switched off, nothing is limited and no trial can be used up.
  expect((await send(a, 'GET', '/plus')).body).toEqual({ on: false, until: null })
  expect((await send(a, 'POST', '/plus/trial', {})).status).toBe(403)
  expect((await send(a, 'GET', '/plus', undefined, on)).body).toEqual({ on: true, until: null })
  // Two taps at the same time still make one trial.
  const tries = await Promise.all([send(a, 'POST', '/plus/trial', {}, on), send(a, 'POST', '/plus/trial', {}, on)])
  expect(tries.map((r) => r.status).sort()).toEqual([200, 409])
  const { until } = (await send(a, 'GET', '/plus', undefined, on)).body as unknown as { until: string }
  expect(Math.abs(Date.parse(until) - Date.now() - 14 * 86_400_000)).toBeLessThan(60_000)
  expect((await send(b, 'GET', '/plus', undefined, { cookie: `${b.cookie}; plus=on` })).body).toEqual({ on: true, until: null })
})
it('does not connect Spotify while the app is sold', async () => {
  const a = await newUser()
  expect((await send(a, 'GET', '/music')).body.clientId).toBe('local-spotify')
  expect((await send(a, 'GET', '/music', undefined, { cookie: `${a.cookie}; plus=on` })).body.clientId).toBe('')
})

it('keeps checkout local and enforces consent, account isolation and one transition per revision', async () => {
  const a = await newUser(),
    b = await newUser()
  const local = { cookie: a.cookie + '; plus=on' }
  const change = (action: string, revision: number, rest = {}) => send(a, 'POST', '/plus/sandbox', { action, revision, ...rest }, local)
  const consent = { consent: true, monthlyPhp: 79 }
  expect((await change('approve', 0)).status).toBe(409)
  await send(a, 'POST', '/plus/trial', {}, local)
  expect((await change('checkout', 0, consent)).status).toBe(409)
  expect((await send(a, 'POST', '/plus/sandbox', { action: 'end-trial', revision: 0 })).status).toBe(404)
  expect((await send(a, 'POST', '/plus/sandbox', { action: 'end-trial', revision: 0 }, { ...local, 'x-account': b.id })).status).toBe(401)
  expect((await change('end-trial', 0)).status).toBe(200)
  expect((await change('checkout', 1)).status).toBe(400)
  expect((await change('checkout', 1, { consent: true, monthlyPhp: 1 })).status).toBe(400)
  expect((await change('checkout', 1, consent)).body.sandbox).toMatchObject({ status: 'pending', paidUntil: null })
  expect((await change('decline', 2)).body.sandbox).toMatchObject({ status: 'declined', paidUntil: null })
  await change('checkout', 3, consent)
  const confirmations = await Promise.all([change('approve', 4), change('approve', 4)])
  expect(confirmations.map((r) => r.status).sort()).toEqual([200, 409])
  const paid = (await send(a, 'GET', '/plus', undefined, local)).body.sandbox as { paidUntil: string }
  expect(Date.parse(paid.paidUntil)).toBeGreaterThan(Date.now())
  expect((await change('miss', 5)).body.sandbox).toMatchObject({ status: 'overdue', paidUntil: paid.paidUntil })
  expect((await change('recover', 6)).body.sandbox).toMatchObject({ status: 'active', paidUntil: paid.paidUntil })
  expect((await change('cancel', 7)).body.sandbox).toMatchObject({ status: 'ending', paidUntil: paid.paidUntil })
  expect((await change('renew', 8)).status).toBe(409)
  expect((await change('expire', 8)).body.sandbox).toMatchObject({ status: 'expired', paidUntil: null })
  expect((await send(a, 'POST', '/plus/trial', {}, local)).status).toBe(409)
  expect((await send(b, 'GET', '/plus', undefined, { cookie: b.cookie + '; plus=on' })).body).toEqual({ on: true, until: null })
})
