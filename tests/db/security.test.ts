import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { SYNC_TABLES } from '../../src/data/types.ts'
import { anonymous, newUser, secondDevice, type User } from './setup.ts'

let a: User
let b: User
const id: Record<string, string> = {}

/** One row in every table that belongs to user A. */
beforeAll(async () => {
  ;[a, b] = await Promise.all([newUser(), newUser()])
  const add = async (table: string, row: object) => {
    id[table] = randomUUID()
    const { error } = await a.client.from(table as 'sets').insert({ id: id[table], user_id: a.id, ...row } as never)
    if (error) throw new Error(`${table}: ${error.message}`)
  }
  id.profiles = a.id
  id.user_settings = a.id
  await add('exercises', { name: 'Private lift', discipline: 'strength', movement: 'squat', tracking: 'load_reps', load_basis: 'total' })
  await add('exercise_muscles', {
    exercise_id: id.exercises,
    group_id: (await a.client.from('muscle_groups').select('id').limit(1)).data![0]!.id,
    role: 'primary',
  })
  await add('programs', { name: 'Private plan', discipline: 'strength' })
  await add('routines', { name: 'Day', program_id: id.programs })
  await add('routine_exercises', { routine_id: id.routines, exercise_id: id.exercises })
  await add('workouts', {
    name: 'Session',
    started_at: new Date().toISOString(),
    local_date: '2026-05-04',
    timezone: 'UTC',
    status: 'active',
  })
  await add('scheduled_sessions', { scheduled_on: '2026-05-04', routine_id: id.routines })
  await add('workout_exercises', {
    workout_id: id.workouts,
    exercise_id: id.exercises,
    exercise_name: 'Private lift',
    discipline: 'strength',
    tracking: 'load_reps',
    load_basis: 'total',
  })
  await add('sets', {
    workout_exercise_id: id.workout_exercises,
    load_value: 80,
    load_unit: 'kg',
    load_kg: 80,
    load_basis: 'total',
    reps: 5,
    status: 'done',
    done_at: new Date().toISOString(),
  })
  await add('measurements', {
    kind: 'body_weight',
    value: 80,
    canonical_unit: 'kg',
    input_value: 80,
    input_unit: 'kg',
    measured_at: new Date().toISOString(),
    local_date: '2026-05-04',
  })
  await add('goals', {
    kind: 'strength',
    metric: 'lift_load',
    title: 'Goal',
    exercise_id: id.exercises,
    target: 100,
    unit: 'kg',
    direction: 'increase',
    source: 'logged',
    starts_on: '2026-05-04',
  })
})

describe.each(SYNC_TABLES)('%s', (table) => {
  it('cannot be read, changed, deleted or written for someone else', async () => {
    const t = () => b.client.from(table as 'sets')
    expect(
      (
        await a.client
          .from(table as 'sets')
          .select('id')
          .eq('id', id[table]!)
      ).data,
    ).toHaveLength(1)
    expect((await t().select('id').eq('id', id[table]!)).data).toEqual([])
    expect((await t().select('id').eq('user_id', a.id)).data).toEqual([])
    expect((await t().update({ last_mutation: randomUUID() }).eq('id', id[table]!).select('id')).data ?? []).toEqual([])
    expect((await t().delete().eq('id', id[table]!).select('id')).data ?? []).toEqual([])
    const row = (
      await a.client
        .from(table as 'sets')
        .select('*')
        .eq('id', id[table]!)
        .single()
    ).data!
    // Neither as the owner nor by handing over a copy.
    expect((await t().insert({ ...row, id: randomUUID() })).error).not.toBeNull()
    expect(
      (
        await a.client
          .from(table as 'sets')
          .update({ user_id: b.id })
          .eq('id', row.id)
          .select('id')
      ).data ?? [],
    ).toEqual([])
    expect(
      (
        await a.client
          .from(table as 'sets')
          .select('id')
          .eq('id', id[table]!)
      ).data,
    ).toHaveLength(1)
    expect(
      (
        await anonymous()
          .from(table as 'sets')
          .select('id')
          .limit(1)
      ).data ?? [],
    ).toEqual([])
  })
})

it("refuses children under someone else's parent", async () => {
  const tries = {
    sets: { workout_exercise_id: id.workout_exercises, load_basis: 'total' },
    workout_exercises: { workout_id: id.workouts, exercise_name: 'x', discipline: 'strength', tracking: 'load_reps', load_basis: 'total' },
    routines: { program_id: id.programs, name: 'x' },
    routine_exercises: { routine_id: id.routines, exercise_id: id.exercises },
    scheduled_sessions: { routine_id: id.routines, scheduled_on: '2026-05-04' },
    exercise_muscles: { exercise_id: id.exercises, group_id: 'chest', role: 'primary' },
    programs: { source_program_id: id.programs, name: 'x', discipline: 'strength' },
    goals: {
      exercise_id: id.exercises,
      kind: 'strength',
      metric: 'lift_load',
      title: 'x',
      target: 1,
      unit: 'kg',
      direction: 'increase',
      source: 'logged',
      starts_on: '2026-05-04',
    },
  }
  for (const [table, row] of Object.entries(tries)) {
    const { error } = await b.client.from(table as 'sets').insert({ id: randomUUID(), user_id: b.id, ...row } as never)
    // Ownership must be the reason: a policy (42501) or an ownership foreign key (23503).
    expect(error?.code, `${table}: ${error?.message}`).toMatch(/42501|23503/)
  }
  const own = randomUUID()
  expect((await b.client.from('programs').insert({ id: own, user_id: b.id, name: 'mine', discipline: 'strength' })).error).toBeNull()
  expect((await b.client.from('programs').update({ source_program_id: id.programs }).eq('id', own)).error?.code).toBe('42501')
})

it('keeps shared content read-only and visible to signed-in people only', async () => {
  const { data } = await b.client.from('exercises').select('id, name').is('user_id', null)
  expect(data!.length).toBeGreaterThan(100)
  expect((await b.client.from('exercises').update({ name: 'Hacked' }).eq('id', data![0]!.id).select('id')).data ?? []).toEqual([])
  expect(
    (
      await b.client.from('exercises').insert({
        id: randomUUID(),
        user_id: null,
        name: 'x',
        discipline: 'strength',
        movement: 'squat',
        tracking: 'reps',
        load_basis: 'none',
      } as never)
    ).error,
  ).not.toBeNull()
  expect(
    (
      await b.client
        .from('muscles')
        .update({ common_name: 'x' } as never)
        .neq('id', '')
    ).error,
  ).not.toBeNull()
  expect((await anonymous().from('muscles').select('id')).data ?? []).toEqual([])
})

it('refuses values that make no sense', async () => {
  const { error } = await a.client.from('sets').update({ load_kg: -5 }).eq('id', id.sets!)
  expect(error?.code).toBe('23514')
  expect((await a.client.from('sets').update({ rpe: 11 }).eq('id', id.sets!)).error?.code).toBe('23514')
})

it('deletes an account with everything in it, after a password sign-in and only for the caller', async () => {
  expect((await anonymous().rpc('delete_my_account')).error).not.toBeNull()
  const victim = await newUser()
  const w = randomUUID()
  await victim.client
    .from('workouts')
    .insert({ id: w, user_id: victim.id, name: 'x', started_at: new Date().toISOString(), local_date: '2026-05-04', timezone: 'UTC' })
  const fresh = await secondDevice(victim)
  expect((await fresh.rpc('delete_my_account')).error).toBeNull()
  // The old token is still signed, so this also shows that no row is left behind it.
  expect((await victim.client.from('workouts').select('id')).data ?? []).toEqual([])
  expect((await victim.client.from('user_settings').select('id')).data ?? []).toEqual([])
  expect((await anonymous().auth.signInWithPassword(victim)).error).not.toBeNull()
  expect((await a.client.from('workouts').select('id').eq('id', id.workouts!)).data).toHaveLength(1)
})
