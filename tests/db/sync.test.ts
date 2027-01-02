import { setTimeout as wait } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { addExercise, addSet, completeSet, deleteWorkout, finishWorkout, startEmpty } from '../../src/data/actions.ts'
import { LocalDb } from '../../src/data/db.ts'
import { exportCsv, exportJson } from '../../src/data/export.ts'
import { loadLog } from '../../src/data/queries.ts'
import { create, draft, save } from '../../src/data/repo.ts'
import { countUnsynced, listProblems, SyncEngine } from '../../src/data/sync.ts'
import { computeRecords } from '../../src/lib/records.ts'
import { enterLoad } from '../../src/lib/units.ts'
import type { Fetcher } from '../../src/lib/api.ts'
import { newUser, own, push, signIn, type User } from './setup.ts'

/** A device has its own local database. The name differs so that two can exist in one process. */
class Device extends LocalDb {
  constructor(userId: string, label: string) {
    const real = LocalDb.nameFor
    LocalDb.nameFor = (u) => `${real(u)}-${label}`
    super(userId)
    LocalDb.nameFor = real
  }
}
async function device(owner: User, label: string, wrap: (real: Fetcher) => Fetcher = (f) => f) {
  const client = await signIn(owner.email)
  const db = new Device(owner.id, label)
  const engine = new SyncEngine(db, wrap(client.fetcher))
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
const serverSet = async (user: User, id: string) => (await own(user, 'sets')).find((s) => s.id === id)!

it('stores a set once when the reply is lost and the write is retried', async () => {
  const user = await newUser()
  let drop = false
  const flaky =
    (real: Fetcher): Fetcher =>
    async (path, init) => {
      const r = await real(path, init)
      if (drop && path.endsWith('/sync/push/sets')) {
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
  const data = (await own(client, 'sets')).filter((s) => !s.deleted_at)
  expect(data.map(({ id, reps, load_value }) => ({ id, reps, load_value }))).toEqual([{ id: setId, reps: 6, load_value: 80 }])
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
  const { db, engine, client } = await device(user, 'one', (real) => async (path, init) => {
    if (slow && path.endsWith('/sync/push/sets')) await wait(300)
    return real(path, init)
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
  expect((await own(client, 'measurements')).map((x) => x.id)).toEqual([m.id])
  await save(db, 'sets', setId, { rpe: 8 })
  await engine.run()
  expect(await countUnsynced(db)).toEqual({ pending: 0, error: 0, conflict: 0 })
})

it("never sends one account's drafts with another account's session", async () => {
  const [a, b] = await Promise.all([newUser(), newUser()])
  const { db } = await device(a, 'one')
  await logOne(db)
  expect(await new SyncEngine(db, b.fetcher).run()).toBe('signed-out')
  expect((await countUnsynced(db)).pending).toBeGreaterThan(0)
  expect(await own(b, 'sets')).toEqual([])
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
  for (let i = 0; i < rows.length; i += 100) expect((await push(user, 'measurements', ...rows.slice(i, i + 100))).status).toBe(200)
  expect(await (await device(user, 'one')).db.measurements.count()).toBe(1300)
})

it('sends a plan whole when it is chosen in the middle of a sync', async () => {
  let during: (() => Promise<unknown>) | null = null
  const busy =
    (real: Fetcher): Fetcher =>
    async (path, init) => {
      // Programs were listed already and routines were not, so a plan written now can be torn apart.
      if (during && path.endsWith('/sync/push/programs')) {
        const write = during
        during = null
        await write()
      }
      return real(path, init)
    }
  const user = await newUser()
  const { db, engine, client } = await device(user, 'one', busy)
  const program = (await db.programs.filter((p) => !p.user_id).first())!
  await create(db, 'programs', { name: 'Older', discipline: program.discipline })
  const copy = draft(db, 'programs', { name: 'Mine', discipline: program.discipline })
  const routine = draft(db, 'routines', { name: 'Day one', program_id: copy.id })
  during = async () => {
    await db.programs.add(copy)
    await db.routines.add(routine)
  }
  expect(await engine.run()).toBe('ok')
  expect(await engine.run()).toBe('ok')
  expect(await countUnsynced(db)).toEqual({ pending: 0, error: 0, conflict: 0 })
  expect((await own(client, 'routines')).map((r) => r.id)).toEqual([routine.id])
})
