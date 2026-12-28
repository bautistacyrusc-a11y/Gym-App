import { setTimeout as wait } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { addExercise, addSet, completeSet, deleteWorkout, finishWorkout, startEmpty } from '../../src/data/actions.ts'
import { LocalDb } from '../../src/data/db.ts'
import { exportCsv, exportJson } from '../../src/data/export.ts'
import { loadLog } from '../../src/data/queries.ts'
import { create, save } from '../../src/data/repo.ts'
import { countUnsynced, listProblems, SyncEngine } from '../../src/data/sync.ts'
import { computeRecords } from '../../src/lib/records.ts'
import { enterLoad } from '../../src/lib/units.ts'
import { newUser, secondDevice, type Client, type User } from './setup.ts'

/** A device has its own local database. The name differs so that two can exist in one process. */
class Device extends LocalDb {
  constructor(userId: string, label: string) {
    const real = LocalDb.nameFor
    LocalDb.nameFor = (u) => `${real(u)}-${label}`
    super(userId)
    LocalDb.nameFor = real
  }
}
async function device(user: User, label: string, fetcher?: typeof fetch) {
  const client = await secondDevice(user, fetcher)
  const db = new Device(user.id, label)
  const engine = new SyncEngine(db, client)
  expect(await engine.run()).toBe('ok')
  return { db, engine, client }
}
async function logOne(db: LocalDb) {
  const settings = (await db.user_settings.get(db.userId))!
  const bench = (await db.exercises.filter((e) => e.name === 'Bench press').first())!
  const w = await startEmpty(db, settings)
  const we = await addExercise(db, settings, w.id, bench.id)
  const s = (await db.sets.where('workout_exercise_id').equals(we).sortBy('position'))[0]!
  await save(db, 'sets', s.id, { ...enterLoad(80, 'kg'), reps: 5 })
  await completeSet(db, s.id, null)
  return { workoutId: w.id, setId: s.id, we, settings }
}
const serverSet = async (client: Client, id: string) => (await client.from('sets').select('*').eq('id', id).single()).data!

it('stores a set once when the reply is lost and the write is retried', async () => {
  const user = await newUser()
  let drop = false
  const flaky: typeof fetch = async (input, init) => {
    const r = await fetch(input, init)
    if (drop && init?.method !== 'GET' && String(input).includes('/rest/v1/sets')) {
      drop = false
      throw new TypeError('Failed to fetch')
    }
    return r
  }
  const { db, engine, client } = await device(user, 'one', flaky)
  const { setId, workoutId } = await logOne(db)
  await finishWorkout(db, workoutId, 'remove')
  drop = true
  expect(await engine.run()).toBe('offline')
  expect((await countUnsynced(db)).pending).toBeGreaterThan(0)
  // The person corrects the set before the connection returns.
  await save(db, 'sets', setId, { reps: 6 })
  expect(await engine.run()).toBe('ok')
  expect(await countUnsynced(db)).toEqual({ pending: 0, error: 0, conflict: 0 })
  const { data } = await client.from('sets').select('id, reps, load_value').is('deleted_at', null)
  expect(data).toEqual([{ id: setId, reps: 6, load_value: 80 }])
})

it('completes a set once even when Done is pressed twice at the same moment', async () => {
  const { db } = await device(await newUser(), 'one')
  const { we, settings } = await logOne(db)
  const extra = await addSet(db, we, settings)
  const results = await Promise.all([completeSet(db, extra, null), completeSet(db, extra, null)])
  expect(results.filter(Boolean)).toHaveLength(1)
})

it('brings a workout to another device and lets a deletion follow', async () => {
  const user = await newUser()
  const [one, two] = await Promise.all([device(user, 'one'), device(user, 'two')])
  const { workoutId } = await logOne(one.db)
  await finishWorkout(one.db, workoutId, 'remove')
  await one.engine.run()
  await two.engine.run()
  expect(computeRecords(await loadLog(two.db)).map((r) => r.value)).toEqual([80])
  const undo = await deleteWorkout(two.db, workoutId)
  await two.engine.run()
  await one.engine.run()
  expect(await loadLog(one.db)).toEqual([])
  await undo()
  await two.engine.run()
  await one.engine.run()
  expect(computeRecords(await loadLog(one.db)).map((r) => r.value)).toEqual([80])
})

it('asks when two devices changed the same set, and keeps the chosen side', async () => {
  const user = await newUser()
  const [one, two] = await Promise.all([device(user, 'one'), device(user, 'two')])
  const { setId } = await logOne(one.db)
  await one.engine.run()
  await two.engine.run()
  await save(one.db, 'sets', setId, { reps: 7 })
  await save(two.db, 'sets', setId, { reps: 8 })
  await one.engine.run()
  await two.engine.run()
  expect(await countUnsynced(two.db)).toMatchObject({ conflict: 1 })
  expect((await serverSet(one.client, setId)).reps).toBe(7)
  const [problem] = await listProblems(two.db)
  expect(problem?.row._server).toMatchObject({ reps: 7 })
  await two.engine.resolve('sets', setId, 'mine')
  await two.engine.run()
  expect((await serverSet(one.client, setId)).reps).toBe(8)
  await one.engine.run()
  expect((await one.db.sets.get(setId))?.reps).toBe(8)
  // Making the same change on both sides is not a conflict.
  await save(one.db, 'sets', setId, { reps: 9 })
  await save(two.db, 'sets', setId, { reps: 9 })
  await one.engine.run()
  await two.engine.run()
  expect(await countUnsynced(two.db)).toEqual({ pending: 0, error: 0, conflict: 0 })
})

it('keeps an edit that was made while the same row was being sent', async () => {
  const user = await newUser()
  let slow = false
  const { db, engine, client } = await device(user, 'one', async (i, init) => {
    if (slow && init?.method === 'PATCH') await wait(300)
    return fetch(i, init)
  })
  const { setId } = await logOne(db)
  await engine.run()
  await save(db, 'sets', setId, { reps: 6 })
  slow = true
  const running = engine.run()
  await wait(150)
  await save(db, 'sets', setId, { reps: 7 })
  await running
  await engine.run()
  expect((await serverSet(client, setId)).reps).toBe(7)
  expect(await countUnsynced(db)).toEqual({ pending: 0, error: 0, conflict: 0 })
})

it('shows a refused row as an error, keeps it, and goes on with the rest', async () => {
  const { db, engine, client } = await device(await newUser(), 'one')
  const { setId } = await logOne(db)
  await save(db, 'sets', setId, { rpe: 50 })
  const m = await create(db, 'measurements', {
    kind: 'body_weight',
    value: 80,
    canonical_unit: 'kg',
    input_value: 80,
    input_unit: 'kg',
    measured_at: new Date().toISOString(),
    local_date: '2026-05-04',
  })
  await engine.run()
  expect(await countUnsynced(db)).toMatchObject({ error: 1 })
  expect((await client.from('measurements').select('id')).data).toEqual([{ id: m.id }])
  await save(db, 'sets', setId, { rpe: 8 })
  await engine.run()
  expect(await countUnsynced(db)).toEqual({ pending: 0, error: 0, conflict: 0 })
})

it("never sends one account's drafts with another account's session", async () => {
  const [a, b] = await Promise.all([newUser(), newUser()])
  const { db } = await device(a, 'one')
  await logOne(db)
  expect(await new SyncEngine(db, b.client).run()).toBe('signed-out')
  expect((await countUnsynced(db)).pending).toBeGreaterThan(0)
  expect((await b.client.from('sets').select('id')).data).toEqual([])
  expect(await new LocalDb(b.id).sets.count()).toBe(0)
})

it('exports only what the account owns', async () => {
  const { db } = await device(await newUser(), 'one')
  const { workoutId } = await logOne(db)
  await finishWorkout(db, workoutId, 'remove')
  const json = JSON.parse(await exportJson(db)) as { sets: { user_id: string }[]; exercises: unknown[] }
  expect(json.exercises).toEqual([])
  expect(json.sets.map((s) => s.user_id)).toEqual([db.userId])
  const lines = (await exportCsv(db)).trim().split('\r\n')
  expect(lines).toHaveLength(2)
  expect(lines[1]).toContain('Bench press')
})

it('pages through a large history', async () => {
  const user = await newUser()
  const rows = Array.from({ length: 1300 }, (_, i) => ({
    id: randomUUID(),
    user_id: user.id,
    kind: 'body_weight',
    value: 70 + i / 100,
    canonical_unit: 'kg',
    input_value: 70,
    input_unit: 'kg',
    measured_at: new Date().toISOString(),
    local_date: '2026-05-04',
  }))
  expect((await user.client.from('measurements').insert(rows)).error).toBeNull()
  expect(await (await device(user, 'one')).db.measurements.count()).toBe(1300)
})
