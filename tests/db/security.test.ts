import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { SYNC_TABLES } from '../../src/data/types.ts'
import { answer, APP, newUser, own, push, readAll, send, signIn, start, token, type Row, type User } from './setup.ts'

let a: User
let b: User
const id: Record<string, string> = {}
const now = new Date().toISOString()

const ROWS: [string, (id: Record<string, string>) => Row][] = [
  ['exercises', () => ({ name: 'Private lift', discipline: 'strength', movement: 'squat', tracking: 'load_reps', load_basis: 'total' })],
  ['exercise_muscles', (id) => ({ exercise_id: id.exercises, group_id: 'deltoid', role: 'primary' })],
  ['programs', () => ({ name: 'Private plan', discipline: 'strength', weekdays: [1, 3], active: true })],
  ['routines', (id) => ({ name: 'Day', program_id: id.programs })],
  ['routine_exercises', (id) => ({ routine_id: id.routines, exercise_id: id.exercises })],
  [
    'workouts',
    (id) => ({
      name: 'Session',
      started_at: now,
      local_date: '2026-05-04',
      routine_id: id.routines,
      program_id: id.programs,
      plan: { a: [1] },
    }),
  ],
  ['scheduled_sessions', (id) => ({ scheduled_on: '2026-05-04', routine_id: id.routines, workout_id: id.workouts })],
  [
    'workout_exercises',
    (id) => ({
      workout_id: id.workouts,
      exercise_id: id.exercises,
      exercise_name: 'Private lift',
      discipline: 'strength',
      tracking: 'load_reps',
      load_basis: 'total',
    }),
  ],
  [
    'sets',
    (id) => ({
      workout_exercise_id: id.workout_exercises,
      load_value: 80,
      load_unit: 'kg',
      load_kg: 80,
      reps: 5,
      status: 'done',
      done_at: now,
    }),
  ],
  [
    'measurements',
    () => ({
      kind: 'body_weight',
      value: 80,
      canonical_unit: 'kg',
      input_value: 80,
      input_unit: 'kg',
      measured_at: now,
      local_date: '2026-05-04',
    }),
  ],
  [
    'goals',
    (id) => ({
      kind: 'strength',
      metric: 'lift_load',
      title: 'Goal',
      exercise_id: id.exercises,
      target: 100,
      unit: 'kg',
      direction: 'increase',
      source: 'logged',
      starts_on: '2026-05-04',
    }),
  ],
  ['foods', () => ({ name: 'Private shake', portion: 'glass', kcal: 300, protein_g: 30 })],
  [
    'food_entries',
    (id) => ({
      local_date: '2026-05-04',
      meal: 'lunch',
      food_key: id.foods,
      name: 'Private shake',
      amount: 1,
      portion: 'glass',
      kcal: 300,
      protein_g: 30,
    }),
  ],
  ['saved_meals', () => ({ name: 'Private meal', items: [{ name: 'Private shake' }] })],
]
async function fill(user: User, ids: Record<string, string>) {
  ids.profiles = ids.user_settings = user.id
  for (const [table, row] of ROWS) {
    ids[table] = randomUUID()
    const r = await push(user, table, { id: ids[table], ...row(ids) })
    if (r.body.stored?.length !== 1) throw new Error(`${table}: ${JSON.stringify(r)}`)
  }
}

/** One row in every table that belongs to user A. */
beforeAll(async () => {
  ;[a, b] = await Promise.all([newUser(), newUser()])
  await fill(a, id)
})

describe.each(SYNC_TABLES)('%s', (table) => {
  it('cannot be read, changed or written for someone else', async () => {
    const mine = (await own(a, table)).find((r) => r.id === id[table])!
    expect(mine).toBeTruthy()
    expect((await readAll(b, table)).filter((r) => r.user_id !== b.id && r.user_id !== null)).toEqual([])
    // As a new row, as an update, and under the owner's name.
    for (const version of [0, mine.version]) {
      const r = await push(b, table, { ...mine, user_id: b.id, version, last_mutation: randomUUID() })
      expect(r.body.stored ?? []).toEqual([])
      expect(r.body.server ?? []).toEqual([])
    }
    expect((await push(b, table, { ...mine })).status).toBe(422)
    // Handing a row to someone else is refused too.
    expect((await push(a, table, { ...mine, user_id: b.id })).status).toBe(422)
    // Naming the other account does not open it.
    expect((await send(b, 'POST', '/sync/pull', { cursors: { [table]: ['', ''] } }, { 'x-account': a.id })).status).toBe(401)
    expect((await own(a, table)).find((r) => r.id === id[table])).toEqual(mine)
  })
})

it("refuses children under someone else's parent", async () => {
  const strength = { discipline: 'strength', tracking: 'load_reps', load_basis: 'total' }
  const tries: [string, Row][] = [
    ['sets', { workout_exercise_id: id.workout_exercises }],
    ['workout_exercises', { workout_id: id.workouts, exercise_name: 'x', ...strength }],
    ['routines', { program_id: id.programs, name: 'x' }],
    ['routine_exercises', { routine_id: id.routines, exercise_id: id.exercises }],
    ['scheduled_sessions', { routine_id: id.routines, scheduled_on: '2026-05-04' }],
    ['workouts', { routine_id: id.routines, name: 'x', started_at: now, local_date: '2026-05-04' }],
    ['exercise_muscles', { exercise_id: id.exercises, group_id: 'deltoid', role: 'primary' }],
    ['programs', { source_program_id: id.programs, name: 'x', discipline: 'strength' }],
    ['goals', { ...ROWS.find(([t]) => t === 'goals')![1](id) }],
  ]
  for (const [table, row] of tries) {
    const r = await push(b, table, { id: randomUUID(), ...row })
    expect(r.status, table).toBe(422)
    expect(r.body.error, table).toMatch(/^(missing|forbidden)$/)
  }
  const mine = randomUUID()
  expect((await push(b, 'programs', { id: mine, name: 'mine', discipline: 'strength' })).status).toBe(200)
  expect((await push(b, 'programs', { id: mine, version: 1, source_program_id: id.programs })).body.error).toBe('forbidden')
})

it('keeps shared content read-only and visible to signed-in people only', async () => {
  const shared = (await readAll(b, 'exercises')).filter((r) => r.user_id === null)
  expect(shared.length).toBeGreaterThan(100)
  const r = await push(b, 'exercises', { ...shared[0]!, user_id: b.id, name: 'Hacked' })
  expect(r.body.stored).toEqual([])
  expect((await push(b, 'exercises', { ...shared[0]!, id: randomUUID(), user_id: null })).status).toBe(422)
  expect((await push(b, 'muscles', { id: 'x' })).status).toBe(404)
  expect((await push(b, 'users', { id: b.id })).status).toBe(404)
  for (const path of ['/muscles', '/me']) expect((await fetch(`${APP}/api${path}`)).status).toBe(401)
  expect(
    (await fetch(`${APP}/api/sync/pull`, { method: 'POST', headers: { origin: APP }, body: '{"cursors":{"exercises":["",""]}}' })).status,
  ).toBe(401)
})

it('refuses values that make no sense, and stores none of a batch that has one', async () => {
  const set = { workout_exercise_id: id.workout_exercises, load_value: 80, load_kg: 80, reps: 5 }
  for (const bad of [{ load_kg: -5 }, { load_kg: 90 }, { reps: 5.5 }, { reps: 'many' }, { load_value: null }, { status: 'done' }]) {
    const good = randomUUID()
    const r = await push(a, 'sets', { id: good, ...set, status: 'planned' }, { id: randomUUID(), ...set, status: 'planned', ...bad })
    expect(r.body.error, JSON.stringify(bad)).toBe('range')
    expect((await own(a, 'sets')).some((x) => x.id === good)).toBe(false)
  }
  const day = { name: 'x', started_at: now }
  for (const local_date of ['2026-02-30', 'today', ''])
    expect((await push(a, 'workouts', { id: randomUUID(), ...day, local_date })).status).toBe(422)
  expect((await push(a, 'workouts', { id: randomUUID(), name: 'x', started_at: 'now', local_date: '2026-05-04' })).status).toBe(422)
})

it('refuses requests that another site makes with the cookie', async () => {
  const r = await fetch(`${APP}/api/sync/pull`, {
    method: 'POST',
    headers: { cookie: a.cookie, 'x-account': a.id, origin: 'https://evil.example' },
    body: '{"cursors":{}}',
  })
  expect(r.status).toBe(403)
})

describe('signing in', () => {
  const email = `db-${randomUUID()}@example.com`
  it.each([
    ['another issuer', { iss: 'https://evil.example' }],
    ['another app', { aud: 'other-client' }],
    ['an old token', { exp: 1000 }],
    ['a replayed token', { nonce: 'other' }],
    ['an unverified email', { email_verified: false }],
  ])('refuses %s', async (_, claims) => {
    const flow = await start()
    const r = await answer(flow.cookie, { state: flow.to.searchParams.get('state')!, id_token: await token(flow.to, email, claims) })
    expect(r).toMatchObject({ to: '/?problem=failed', session: undefined })
  })
  it('refuses a changed token, an unsigned token, a wrong state and a missing cookie', async () => {
    const flow = await start()
    const state = flow.to.searchParams.get('state')!
    const good = await token(flow.to, email)
    const [h, p, s] = good.split('.') as [string, string, string]
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString()) as object
    const other = Buffer.from(JSON.stringify({ ...claims, sub: 'someone-else' })).toString('base64url')
    const none = Buffer.from('{"alg":"none"}').toString('base64url')
    for (const id_token of [`${h}.${other}.${s}`, `${none}.${p}.`, `${none}.${p}.${s}`, ''])
      expect(await answer(flow.cookie, { state, id_token })).toMatchObject({ to: '/?problem=failed', session: undefined })
    for (const [cookie, st] of [
      [flow.cookie, 'other'],
      ['', state],
    ] as const)
      expect(await answer(cookie, { state: st, id_token: good })).toMatchObject({ to: '/?problem=expired', session: undefined })
  })
  it('asks for the right thing, hides its cookies from scripts, and only returns inside the app', async () => {
    const flow = await start('?back=/settings')
    expect(Object.fromEntries(flow.to.searchParams)).toMatchObject({
      response_type: 'id_token',
      response_mode: 'form_post',
      scope: 'openid email',
      redirect_uri: `${APP}/api/auth/callback`,
    })
    const state = flow.to.searchParams.get('state')!
    const r = await answer(flow.cookie, { state, id_token: await token(flow.to, email) })
    expect(r.to).toBe('/settings')
    for (const c of [...flow.raw, ...r.raw]) expect(c).toMatch(/^__Host-.*Path=\/;.*HttpOnly; Secure/)
    for (const back of ['https://evil.example', '//evil.example', '/\\evil.example']) {
      const f = await start(`?back=${encodeURIComponent(back)}`)
      const out = await answer(f.cookie, { state: f.to.searchParams.get('state')!, id_token: await token(f.to, email) })
      expect(out.to).toBe('/')
    }
  })
  it('confirms one named account without switching to another', async () => {
    const flow = await start(`?as=${a.id}`)
    const r = await answer(flow.cookie, { state: flow.to.searchParams.get('state')!, id_token: await token(flow.to, b.email) })
    expect(r).toMatchObject({ to: '/?problem=account', session: undefined })
  })
  it('brings the same person back to the same log, and signing out ends only that device', async () => {
    const again = await signIn(a.email)
    expect(again.id).toBe(a.id)
    expect((await send(again, 'POST', '/auth/sign-out')).status).toBe(200)
    expect((await again.fetcher('/api/me')).status).toBe(401)
    expect((await a.fetcher('/api/me')).status).toBe(200)
  })
})

it('deletes an account with everything in it, on every device and only for the caller', async () => {
  const victim = await newUser()
  await fill(victim, {})
  const phone = await signIn(victim.email)
  expect((await send(victim, 'DELETE', '/account')).status).toBe(200)
  for (const device of [victim, phone]) expect((await device.fetcher('/api/me')).status).toBe(401)
  const back = await signIn(victim.email)
  expect(back.id).not.toBe(victim.id)
  for (const t of SYNC_TABLES) expect(await own(back, t), t).toHaveLength(t === 'profiles' || t === 'user_settings' ? 1 : 0)
  expect((await own(a, 'workouts')).map((w) => w.id)).toContain(id.workouts)
})

describe('shared foods', () => {
  const add = async (user: User, name: string, more: Row = {}) => {
    const food = randomUUID()
    const r = await push(user, 'foods', {
      id: food,
      name,
      portion: 'piece',
      kcal: 300,
      protein_g: 10,
      carbs_g: 30,
      fat_g: 12,
      shared: true,
      ...more,
    })
    expect(r.body.stored).toHaveLength(1)
    return food
  }
  const find = async (user: User, q: string) =>
    ((await send(user, 'POST', '/foods/search', { q })).body as unknown as { foods: Row[] }).foods

  it('are found by others without a word about who added them', async () => {
    const tag = randomUUID().slice(0, 8)
    const food = await add(a, `Burger steak ${tag}`)
    const hidden = await add(a, `Secret steak ${tag}`, { shared: false })
    const found = await find(b, `STEAK ${tag}`)
    expect(found.map((f) => f.id)).toEqual([food])
    expect(found.map((f) => f.id)).not.toContain(hidden)
    expect(Object.keys(found[0]!).sort()).toEqual(['carbs_g', 'fat_g', 'id', 'kcal', 'name', 'people', 'portion', 'protein_g'])
    expect(JSON.stringify(found)).not.toContain(a.id)
    // Their own foods are in the app already.
    expect(await find(a, tag)).toEqual([])
    // Finding is not owning.
    const r = await push(b, 'foods', { id: food, name: 'Changed', portion: 'piece', kcal: 1, version: 1 })
    expect(r.body.stored ?? []).toEqual([])
    expect((await find(b, tag))[0]!.name).toBe(`Burger steak ${tag}`)
    // A word search takes signs as they are.
    expect(await find(b, `% ${tag}`)).toEqual([])
  })

  it('come with the most used first', async () => {
    const tag = randomUUID().slice(0, 8)
    const [one, two] = [await add(a, `Rice one ${tag}`), await add(a, `Rice two ${tag}`)]
    await push(b, 'food_entries', {
      id: randomUUID(),
      local_date: '2026-05-04',
      meal: 'lunch',
      food_key: one,
      name: 'x',
      amount: 1,
      portion: 'piece',
      kcal: 300,
    })
    expect((await find(b, tag)).map((f) => [f.id, f.people])).toEqual([
      [one, 1],
      [two, 0],
    ])
  })

  it('disappear when they are wrong, reported, no longer shared or their account is gone', async () => {
    const tag = randomUUID().slice(0, 8)
    await add(a, `Impossible ${tag}`, { kcal: 10, fat_g: 90 })
    await add(a, `See www.example.com ${tag}`)
    expect(await find(b, tag)).toEqual([])
    const [c, d, e] = await Promise.all([newUser(), newUser(), newUser()])
    const food = await add(a, `Fake shake ${tag}`)
    const report = (user: User) => send(user, 'POST', '/foods/report', { id: food })
    await report(a)
    await report(b)
    await report(b)
    expect(await find(b, tag)).toEqual([])
    expect(await find(e, tag)).toHaveLength(1)
    await report(c)
    await report(d)
    expect(await find(e, tag)).toEqual([])

    const pie = randomUUID().slice(0, 8)
    const theirs = await add(c, `Leaving pie ${pie}`)
    expect((await find(e, pie)).map((f) => f.id)).toEqual([theirs])
    await send(c, 'DELETE', '/account')
    expect(await find(e, pie)).toEqual([])
  })

  it('need a sign-in and a sensible question', async () => {
    const r = await fetch(`${APP}/api/foods/search`, { method: 'POST', headers: { origin: APP }, body: '{"q":"rice"}' })
    expect(r.status).toBe(401)
    for (const q of [undefined, 5, 'x'.repeat(81)]) expect((await send(b, 'POST', '/foods/search', { q })).status).toBe(400)
  })
})
