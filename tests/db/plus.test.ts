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
