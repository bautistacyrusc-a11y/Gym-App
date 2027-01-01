/** The things a person can do, each written as one local transaction-like step on top of repo.ts. */
import { endPause } from '../lib/elapsed.ts'
import { addDays, daysBetween, deviceTimezone, localDate } from '../lib/dates.ts'
import { allOutFor } from '../lib/progression.ts'
import { planSessions } from '../lib/schedule.ts'
import { enterLoad, fromKg, round, toKg, type LoadUnit } from '../lib/units.ts'
import type { Adapted } from '../lib/adapt.ts'
import { attempts, BAR, loadable, MAIN, startingLoad, warmups, type Lift, type Maxes } from '../lib/weights.ts'
import type { LocalDb, RestTimer } from './db.ts'
import { previousPerformance, programRoutines, rolesOf, routineLines, workoutDetail } from './queries.ts'
import { alive, create, createMany, draft, newId, put, remove, save, type Fields } from './repo.ts'
import type {
  Exercise,
  LoadBasis,
  Local,
  Program,
  ScheduledSession,
  SetRow,
  Settings,
  Target,
  Tracking,
  Workout,
  WorkoutExercise,
} from './types.ts'

const SCHEDULE_WEEKS = 4

// Building a session ---------------------------------------------------------------------------

type Line = Partial<Fields<'routine_exercises'>>

const VALUE_FIELDS = [
  'load_value',
  'load_unit',
  'load_kg',
  'load_basis',
  'reps',
  'duration_ms',
  'distance_value',
  'distance_unit',
  'distance_m',
  'height_cm',
  'side',
  'implement_count',
  'rounds',
  'work_seconds',
  'interval_rest_seconds',
  'sequence',
] as const
type Values = Partial<Pick<SetRow, (typeof VALUE_FIELDS)[number]>>
export const valuesOf = (s: SetRow): Values => Object.fromEntries(VALUE_FIELDS.map((f) => [f, s[f]])) as Values

function targetValues(line: Line, tracking: string, settings: Pick<Settings, 'distance_unit'>): Values {
  const v: Values = {}
  if (line.reps_min != null) v.reps = line.reps_min
  if (line.duration_seconds != null) v.duration_ms = line.duration_seconds * 1000
  if (line.distance_m != null) {
    const unit = tracking === 'distance_time' ? settings.distance_unit : 'm'
    const per = unit === 'km' ? 1000 : unit === 'mi' ? 1609.344 : 1
    v.distance_m = line.distance_m
    v.distance_unit = unit
    v.distance_value = Math.round((line.distance_m / per) * 1000) / 1000
    v.distance_m = Math.round(v.distance_value * per * 10000) / 10000
  }
  if (tracking === 'rounds') {
    v.work_seconds = line.duration_seconds ?? null
    v.duration_ms = null
  }
  return v
}

async function buildExercise(
  db: LocalDb,
  settings: Settings,
  workoutId: string,
  position: number,
  exercise: Exercise,
  line: Line,
  deload: boolean,
  part = 1,
): Promise<{ exercise: WorkoutExercise; sets: SetRow[] }> {
  const method = line.set_method ?? 'straight'
  const tracking: Tracking = method === 'attempts' ? 'attempt' : (exercise.tracking as Tracking)
  const basis = exercise.load_basis as LoadBasis
  const previous = await previousPerformance(db, {
    exerciseId: exercise.id,
    tracking,
    basis,
    implement: exercise.implement,
    distance: line.distance_m,
  })
  const working = deload ? Math.max(1, Math.ceil((line.sets ?? 3) / 2)) : (line.sets ?? 3)
  const target: Target = {
    sets: working,
    reps_min: line.reps_min ?? null,
    reps_max: line.reps_max ?? null,
    duration_seconds: line.duration_seconds ?? null,
    distance_m: line.distance_m ?? null,
    interval_seconds: line.interval_seconds ?? null,
    target_rir: line.target_rir ?? null,
    tempo: line.tempo ?? '',
    all_out: settings.all_out && !deload ? allOutFor(exercise, method) : null,
    increment_kg: line.increment_kg ?? null,
    notes: line.notes ?? '',
  }
  const we = draft(db, 'workout_exercises', {
    workout_id: workoutId,
    exercise_id: exercise.id,
    position,
    exercise_name: exercise.name,
    discipline: exercise.discipline,
    tracking,
    load_basis: basis,
    implement: exercise.implement,
    per_side: exercise.per_side,
    competition_lift: exercise.competition_lift,
    muscles: (await rolesOf(db, exercise.id)) as never,
    target: target as never,
    set_method: method,
    group_key: line.group_key ?? null,
    rest_seconds: line.rest_seconds ?? settings.default_rest_seconds,
  })
  const kinds: string[] = [
    ...Array<string>(line.warmup_sets ?? 0).fill('warmup'),
    ...Array.from({ length: working }, (_, i) => (method === 'top_backoff' && i > 0 ? 'backoff' : 'working')),
    ...(method === 'drop' ? ['drop'] : []),
  ]
  const seen: Record<string, number> = {}
  // A weight set for this plan counts until something newer has been logged.
  const planned = line.load_kg != null && (!previous || (line.load_set_at ?? '') > previous.startedAt) ? line.load_kg : null
  const unit = settings.load_unit as LoadUnit
  const light = planned === null ? [] : warmups(planned, line.warmup_sets ?? 0, exercise.implement, unit)
  const share: Record<string, number> = { backoff: 0.9, drop: 0.67 }
  const fromPlan = (kind: string, nth: number): Values => {
    const kg = kind === 'warmup' ? light[nth]!.kg : share[kind] ? loadable(planned! * share[kind], exercise.implement, unit) : planned!
    return { ...enterLoad(round(fromKg(kg, unit), 2), unit), ...(kind === 'warmup' && { reps: light[nth]!.reps }) }
  }
  const base = targetValues(line, tracking, settings)
  /** Less than the usual weight. Help on an assisted exercise stays, because less of it is harder. */
  const lighter = (v: Values): Values => {
    if (part === 1 || !v.load_kg || basis === 'assisted') return v
    const least = exercise.implement === 'barbell' ? toKg(BAR[unit], unit) : 0
    const kg = Math.min(v.load_kg, Math.max(least, loadable(v.load_kg * part, exercise.implement, unit)))
    return { ...v, ...enterLoad(round(fromKg(kg, unit), 2), unit) }
  }
  const sets = kinds.map((kind, i) => {
    const nth = (seen[kind] = (seen[kind] ?? -1) + 1)
    const same = previous?.sets.filter((s) => s.kind === kind) ?? []
    const from = same[nth] ?? same.at(-1)
    return draft(db, 'sets', {
      load_unit: settings.load_unit,
      load_basis: basis,
      ...base,
      ...lighter(planned !== null ? fromPlan(kind, nth) : from ? valuesOf(from) : {}),
      workout_exercise_id: we.id,
      position: i,
      kind,
    })
  })
  return { exercise: we, sets }
}

async function insertWorkout(
  db: LocalDb,
  settings: Settings,
  fields: Partial<Fields<'workouts'>> & { name: string },
  lines: { exercise: Exercise; line: Line }[],
  deload = false,
  change: Pick<Adapted, 'notes' | 'share' | 'easy'> = { notes: [], share: 1, easy: false },
): Promise<Workout> {
  const open = await activeWorkout(db)
  if (open) return open
  const now = new Date()
  const timezone = settings.timezone || deviceTimezone()
  const workout = draft(db, 'workouts', {
    ...fields,
    started_at: now.toISOString(),
    timezone,
    local_date: localDate(now, timezone),
    plan: {
      name: fields.name,
      deload,
      // An easy day says nothing about what someone can lift, so the next session looks past it.
      ...(change.easy && { light: true }),
      ...(change.notes.length && { changed: change.notes }),
      exercises: lines.map(({ exercise, line }) => ({
        name: exercise.name,
        set_method: line.set_method ?? 'straight',
        sets: line.sets ?? 3,
      })),
    } as never,
  })
  const built: { exercise: WorkoutExercise; sets: SetRow[] }[] = []
  for (const [i, l] of lines.entries())
    built.push(await buildExercise(db, settings, workout.id, i, l.exercise, l.line, deload, change.share))
  await db.transaction('rw', db.workouts, db.workout_exercises, db.sets, async () => {
    await createMany(db, 'workouts', [workout])
    await createMany(
      db,
      'workout_exercises',
      built.map((b) => b.exercise),
    )
    await createMany(
      db,
      'sets',
      built.flatMap((b) => b.sets),
    )
  })
  return workout
}

export async function activeWorkout(db: LocalDb): Promise<Workout | undefined> {
  return alive(await db.workouts.where('status').equals('active').toArray()).sort((a, b) => b.started_at.localeCompare(a.started_at))[0]
}

export async function startRoutine(db: LocalDb, settings: Settings, routineId: string, scheduledId?: string): Promise<Workout> {
  const open = await activeWorkout(db)
  if (open) return open
  const routine = await db.routines.get(routineId)
  if (!routine) throw new Error('This routine is no longer available.')
  const scheduled = scheduledId ? await db.scheduled_sessions.get(scheduledId) : undefined
  const own = routine.user_id !== null
  const workout = await insertWorkout(
    db,
    settings,
    { name: routine.name, routine_id: own ? routine.id : null, program_id: own ? routine.program_id : null },
    await routineLines(db, routineId),
    scheduled?.is_deload ?? false,
  )
  if (scheduled) await save(db, 'scheduled_sessions', scheduled.id, { workout_id: workout.id })
  return workout
}

/** Starts today's session as it was changed for today. The plan and its weights stay as they are. */
export async function startAdapted(
  db: LocalDb,
  settings: Settings,
  name: string,
  adapted: Adapted,
  scheduled?: ScheduledSession,
): Promise<Workout> {
  if (await activeWorkout(db)) throw new Error('Finish your open workout first.')
  if (!adapted.lines.length) throw new Error('There is nothing left to train.')
  const routine = scheduled?.routine_id ? await db.routines.get(scheduled.routine_id) : undefined
  const own = routine && routine.user_id !== null ? routine : undefined
  const workout = await insertWorkout(
    db,
    settings,
    { name, routine_id: own?.id ?? null, program_id: own?.program_id ?? null },
    adapted.lines,
    adapted.easy || (scheduled?.is_deload ?? false),
    adapted,
  )
  if (scheduled) await save(db, 'scheduled_sessions', scheduled.id, { workout_id: workout.id })
  return workout
}

/** Three warm-ups and three singles for each main lift: one that is safe, one near the limit and one above it. */
export async function startMaxTest(db: LocalDb, settings: Settings, maxes: Maxes): Promise<Workout> {
  const unit = settings.load_unit as LoadUnit
  const all = alive(await db.exercises.toArray())
  const lines = (Object.keys(MAIN) as Lift[]).flatMap((lift) => {
    const exercise = all.find((e) => !e.user_id && e.name === MAIN[lift])
    return exercise && maxes[lift]
      ? [
          {
            exercise,
            line: {
              set_method: 'attempts',
              sets: 3,
              warmup_sets: 3,
              reps_min: 1,
              reps_max: 1,
              rest_seconds: 240,
              load_kg: attempts(maxes[lift], unit)[0],
              load_set_at: new Date().toISOString(),
            },
          },
        ]
      : []
  })
  if (!lines.length) throw new Error('Enter your numbers first.')
  if (await activeWorkout(db)) throw new Error('Finish your open workout first.')
  const workout = await insertWorkout(db, settings, { name: 'Max test' }, lines)
  for (const { exercise, sets } of await workoutDetail(db, workout.id)) {
    const lift = (Object.keys(MAIN) as Lift[]).find((l) => MAIN[l] === exercise.exercise_name)!
    const tries = attempts(maxes[lift]!, unit)
    for (const [i, s] of sets.filter((x) => x.kind === 'working').entries())
      await save(db, 'sets', s.id, enterLoad(round(fromKg(tries[i]!, unit), 2), unit))
  }
  return workout
}

export const startEmpty = (db: LocalDb, settings: Settings) => insertWorkout(db, settings, { name: 'Open session' }, [])

export async function repeatWorkout(db: LocalDb, settings: Settings, workoutId: string): Promise<Workout> {
  const source = await db.workouts.get(workoutId)
  const lines: { exercise: Exercise; line: Line }[] = []
  for (const { exercise: we, sets } of await workoutDetail(db, workoutId)) {
    const exercise = we.exercise_id ? await db.exercises.get(we.exercise_id) : undefined
    if (!exercise) continue
    const t = we.target as unknown as Target
    lines.push({
      exercise,
      line: {
        ...t,
        set_method: we.set_method,
        group_key: we.group_key,
        rest_seconds: we.rest_seconds,
        sets: Math.max(1, sets.filter((s) => s.kind !== 'warmup' && s.kind !== 'drop').length),
        warmup_sets: sets.filter((s) => s.kind === 'warmup').length,
      },
    })
  }
  return insertWorkout(db, settings, { name: source?.name ?? 'Repeat session', routine_id: source?.routine_id ?? null }, lines)
}

/** Adds to the open session. Without one it first starts what is planned today, or an empty session. */
export async function addToToday(db: LocalDb, settings: Settings, today: string, exerciseId: string): Promise<Workout> {
  let workout = await activeWorkout(db)
  if (!workout) {
    const planned = alive(await db.scheduled_sessions.where('scheduled_on').equals(today).toArray()).find(
      (s) => s.status === 'planned' && !s.workout_id && s.routine_id,
    )
    workout = planned?.routine_id ? await startRoutine(db, settings, planned.routine_id, planned.id) : await startEmpty(db, settings)
  }
  await addExercise(db, settings, workout.id, exerciseId)
  return workout
}

// Editing a session ----------------------------------------------------------------------------

export async function addExercise(db: LocalDb, settings: Settings, workoutId: string, exerciseId: string): Promise<string> {
  const exercise = await db.exercises.get(exerciseId)
  if (!exercise) throw new Error('This exercise is no longer available.')
  const existing = await workoutDetail(db, workoutId)
  const position = Math.max(-1, ...existing.map((e) => e.exercise.position)) + 1
  const method = exercise.tracking === 'hold' ? 'hold' : 'straight'
  const built = await buildExercise(
    db,
    settings,
    workoutId,
    position,
    exercise,
    { set_method: method, sets: exercise.tracking === 'distance_time' ? 1 : 3 },
    false,
  )
  await createMany(db, 'workout_exercises', [built.exercise])
  await createMany(db, 'sets', built.sets)
  return built.exercise.id
}

/** Swaps the exercise but keeps anything already logged under the old name. */
export async function substituteExercise(db: LocalDb, settings: Settings, weId: string, exerciseId: string): Promise<string> {
  const old = await db.workout_exercises.get(weId)
  const exercise = await db.exercises.get(exerciseId)
  if (!old || !exercise) throw new Error('This exercise is no longer available.')
  const sets = alive(await db.sets.where('workout_exercise_id').equals(weId).toArray())
  const open = sets.filter((s) => s.status !== 'done')
  const logged = sets.length - open.length
  const t = old.target as unknown as Target
  const built = await buildExercise(
    db,
    settings,
    old.workout_id,
    old.position + (logged ? 1 : 0),
    exercise,
    {
      ...t,
      set_method: old.set_method,
      group_key: old.group_key,
      rest_seconds: old.rest_seconds,
      sets: Math.max(1, open.filter((s) => s.kind !== 'warmup').length),
      warmup_sets: open.filter((s) => s.kind === 'warmup').length,
    },
    false,
  )
  if (logged) {
    await remove(
      db,
      open.map((s) => ({ table: 'sets' as const, id: s.id })),
    )
    for (const e of await workoutDetail(db, old.workout_id))
      if (e.exercise.position > old.position) await save(db, 'workout_exercises', e.exercise.id, { position: e.exercise.position + 1 })
  } else await removeExercise(db, weId)
  await createMany(db, 'workout_exercises', [built.exercise])
  await createMany(db, 'sets', built.sets)
  return built.exercise.id
}

export async function removeExercise(db: LocalDb, weId: string) {
  const sets = await db.sets.where('workout_exercise_id').equals(weId).toArray()
  return remove(db, [{ table: 'workout_exercises', id: weId }, ...sets.map((s) => ({ table: 'sets' as const, id: s.id }))])
}

export async function duplicateExercise(db: LocalDb, weId: string) {
  const source = await db.workout_exercises.get(weId)
  if (!source) return
  const all = await workoutDetail(db, source.workout_id)
  for (const e of all)
    if (e.exercise.position > source.position) await save(db, 'workout_exercises', e.exercise.id, { position: e.exercise.position + 1 })
  const copy = draft(db, 'workout_exercises', { ...fieldsOf(source), id: newId(), position: source.position + 1 })
  const sets = all.find((e) => e.exercise.id === weId)?.sets ?? []
  await createMany(db, 'workout_exercises', [copy])
  await createMany(
    db,
    'sets',
    sets.map((s, i) => draft(db, 'sets', { ...valuesOf(s), kind: s.kind, position: i, workout_exercise_id: copy.id })),
  )
}

/** Drops bookkeeping columns so a row can seed a new one. */
function fieldsOf<R extends { id: string }>(row: R): Omit<R, 'id'> {
  const out: Record<string, unknown> = { ...row }
  for (const k of [
    'id',
    'user_id',
    'version',
    'last_mutation',
    'created_at',
    'updated_at',
    'deleted_at',
    '_state',
    '_sent',
    '_error',
    '_server',
  ])
    delete out[k]
  return out as Omit<R, 'id'>
}

export async function moveExercise(db: LocalDb, workoutId: string, weId: string, by: -1 | 1) {
  const list = (await workoutDetail(db, workoutId)).map((e) => e.exercise)
  const i = list.findIndex((e) => e.id === weId)
  const j = i + by
  if (i < 0 || j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  for (const [position, e] of list.entries()) if (e.position !== position) await save(db, 'workout_exercises', e.id, { position })
}

export async function addSet(db: LocalDb, weId: string, settings: Settings, kind = 'working'): Promise<string> {
  const we = await db.workout_exercises.get(weId)
  const sets = alive(await db.sets.where('workout_exercise_id').equals(weId).toArray()).sort((a, b) => a.position - b.position)
  const last = sets.at(-1)
  const row = await create(db, 'sets', {
    load_unit: settings.load_unit,
    load_basis: we?.load_basis ?? 'total',
    ...(last ? valuesOf(last) : {}),
    kind,
    position: (last?.position ?? -1) + 1,
    workout_exercise_id: weId,
  })
  return row.id
}

export async function moveSet(db: LocalDb, setId: string, by: -1 | 1) {
  const row = await db.sets.get(setId)
  if (!row) return
  const list = alive(await db.sets.where('workout_exercise_id').equals(row.workout_exercise_id).toArray()).sort(
    (a, b) => a.position - b.position,
  )
  const i = list.findIndex((s) => s.id === setId)
  const j = i + by
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  for (const [position, s] of list.entries()) if (s.position !== position) await save(db, 'sets', s.id, { position })
}

/** Marks a set done exactly once. A second tap while the first is being written changes nothing. */
export async function completeSet(db: LocalDb, setId: string, success: boolean | null): Promise<boolean> {
  return db.transaction('rw', db.sets, async () => {
    const row = await db.sets.get(setId)
    if (!row || row.deleted_at || (row.status === 'done' && row.success === success)) return false
    await save(db, 'sets', setId, { status: 'done', done_at: row.done_at ?? new Date().toISOString(), success })
    // Rows that are still blank take over these values as a suggestion.
    const later = alive(await db.sets.where('workout_exercise_id').equals(row.workout_exercise_id).toArray())
    for (const s of later) {
      const blank = s.load_kg === null && s.reps === null && s.duration_ms === null && s.distance_m === null && s.rounds === null
      if (s.id !== setId && s.status === 'planned' && s.kind === row.kind && blank) await save(db, 'sets', s.id, valuesOf(row))
    }
    return true
  })
}
export const reopenSet = (db: LocalDb, setId: string) => save(db, 'sets', setId, { status: 'planned', done_at: null, success: null })

export async function finishWorkout(db: LocalDb, workoutId: string, open: 'skip' | 'remove') {
  const workout = await db.workouts.get(workoutId)
  if (!workout || workout.status === 'finished') return
  for (const { exercise, sets } of await workoutDetail(db, workoutId)) {
    const undone = sets.filter((s) => s.status === 'planned')
    if (open === 'skip') for (const s of undone) await save(db, 'sets', s.id, { status: 'skipped' })
    else if (undone.length === sets.length) await removeExercise(db, exercise.id)
    else
      await remove(
        db,
        undone.map((s) => ({ table: 'sets' as const, id: s.id })),
      )
  }
  const now = Date.now()
  await save(db, 'workouts', workoutId, {
    status: 'finished',
    finished_at: new Date(now).toISOString(),
    ...(workout.paused_at && endPause(workout, now)),
  })
  for (const s of alive(await db.scheduled_sessions.where('workout_id').equals(workoutId).toArray()))
    await save(db, 'scheduled_sessions', s.id, { status: 'done' })
  await db.meta.bulkDelete(['timer', 'held'])
}

/** Stops the clock of a session, and a rest that is running. */
export async function pauseWorkout(db: LocalDb, workout: Workout) {
  const timer = (await db.meta.get('timer'))?.value as RestTimer | undefined
  const left = timer ? timer.endsAt - Date.now() : 0
  if (timer && left > 0) await db.meta.put({ key: 'held', value: { timer, left } })
  await db.meta.delete('timer')
  await save(db, 'workouts', workout.id, { paused_at: new Date().toISOString() })
}
export async function resumeWorkout(db: LocalDb, workout: Workout) {
  const held = (await db.meta.get('held'))?.value as { timer: RestTimer; left: number } | undefined
  await db.meta.delete('held')
  if (held?.timer.workoutId === workout.id) await db.meta.put({ key: 'timer', value: { ...held.timer, endsAt: Date.now() + held.left } })
  await save(db, 'workouts', workout.id, endPause(workout))
}

export async function deleteWorkout(db: LocalDb, workoutId: string) {
  const detail = await db.workout_exercises.where('workout_id').equals(workoutId).toArray()
  const sets = await db.sets
    .where('workout_exercise_id')
    .anyOf(detail.map((e) => e.id))
    .toArray()
  const scheduled = alive(await db.scheduled_sessions.where('workout_id').equals(workoutId).toArray())
  for (const s of scheduled) await save(db, 'scheduled_sessions', s.id, { status: 'planned', workout_id: null })
  const timer = (await db.meta.get('timer'))?.value as { workoutId: string } | undefined
  if (timer?.workoutId === workoutId) await db.meta.delete('timer')
  const undo = await remove(db, [
    { table: 'workouts', id: workoutId },
    ...detail.map((e) => ({ table: 'workout_exercises' as const, id: e.id })),
    ...sets.map((s) => ({ table: 'sets' as const, id: s.id })),
  ])
  return async () => {
    await undo()
    for (const s of scheduled) await save(db, 'scheduled_sessions', s.id, { status: s.status, workout_id: workoutId })
  }
}

/**
 * Joins an exercise with the one below it, or takes it out of its group. Works on sessions and
 * routines alike and returns only what has to change.
 */
export function groupPatches(list: { id: string; group_key: string | null; set_method: string }[], index: number, join: boolean) {
  const keys = list.map((e) => e.group_key)
  if (join) {
    if (index + 1 >= list.length) return []
    const used = new Set(keys)
    const key = keys[index] ?? keys[index + 1] ?? [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((k) => !used.has(k)) ?? 'A'
    keys[index] = key
    keys[index + 1] = key
  } else keys[index] = null
  return list.flatMap((e, i) => {
    let key: string | null = keys[i] ?? null
    const size = keys.filter((k) => k && k === key).length
    if (size < 2) key = null
    const grouped = e.set_method === 'superset' || e.set_method === 'circuit'
    const method = key
      ? e.set_method === 'straight' || grouped
        ? size > 2
          ? 'circuit'
          : 'superset'
        : e.set_method
      : grouped
        ? 'straight'
        : e.set_method
    return key === e.group_key && method === e.set_method ? [] : [{ id: e.id, patch: { group_key: key, set_method: method } }]
  })
}

/** Moves a finished session to another day and length. Clock times stay as they were. */
export async function retimeWorkout(db: LocalDb, workout: Workout, date: string, minutes: number) {
  const shift = daysBetween(workout.local_date, date) * 86_400_000
  const start = new Date(workout.started_at).getTime() + shift
  await save(db, 'workouts', workout.id, {
    local_date: date,
    started_at: new Date(start).toISOString(),
    finished_at: new Date(start + minutes * 60_000).toISOString(),
    paused_ms: null,
  })
}

// Programs and routines ------------------------------------------------------------------------

async function copyRoutine(db: LocalDb, routineId: string, fields: Partial<Fields<'routines'>>, swap: Map<string, string> = new Map()) {
  const source = await db.routines.get(routineId)
  if (!source) throw new Error('This routine is no longer available.')
  const lines = await routineLines(db, routineId)
  const copy = await create(db, 'routines', { name: source.name, notes: source.notes, position: source.position, ...fields })
  await createMany(
    db,
    'routine_exercises',
    lines.map(({ line }) =>
      draft(db, 'routine_exercises', {
        ...fieldsOf(line),
        routine_id: copy.id,
        exercise_id: swap.get(line.exercise_id) ?? line.exercise_id,
      }),
    ),
  )
  return copy
}

/** Copies a program into the account. The copy is what gets edited and scheduled. */
export async function adoptProgram(
  db: LocalDb,
  program: Program,
  o: { startOn: string; weekdays: number[]; swap?: Map<string, string>; name?: string },
): Promise<string> {
  const copy = await create(db, 'programs', {
    ...fieldsOf(program),
    source_program_id: program.id,
    name: o.name ?? program.name,
    active: false,
    scheduled_through: null,
    weekdays: o.weekdays,
    days_per_week: o.weekdays.length,
  })
  for (const r of await programRoutines(db, program.id)) await copyRoutine(db, r.id, { program_id: copy.id }, o.swap)
  await activateProgram(db, copy.id, o.startOn, o.weekdays)
  return copy.id
}

/** Gives every exercise that can be worked out from the three lifts its weight. Returns how many got one. */
export async function setPlanWeights(db: LocalDb, programId: string, maxes: Maxes, unit: LoadUnit): Promise<number> {
  const load_set_at = new Date().toISOString()
  let count = 0
  for (const r of await programRoutines(db, programId))
    for (const { line, exercise } of await routineLines(db, r.id)) {
      const load_kg = startingLoad(exercise, line, maxes, unit)
      if (load_kg === null) continue
      await save(db, 'routine_exercises', line.id, { load_kg, load_set_at })
      count++
    }
  return count
}

/** Makes one program the current one. Past sessions of other programs stay exactly as they were. */
export async function activateProgram(db: LocalDb, programId: string, startOn: string, weekdays: number[]) {
  for (const p of alive(await db.programs.toArray())) {
    if (p.user_id === null || !p.active) continue
    await clearPlanned(db, p.id, startOn)
    if (p.id !== programId) await save(db, 'programs', p.id, { active: false })
  }
  await db.meta.put({ key: `start:${programId}`, value: startOn })
  await save(db, 'programs', programId, { active: true, weekdays, days_per_week: weekdays.length, scheduled_through: addDays(startOn, -1) })
  await extendSchedule(db, startOn)
}

export async function stopProgram(db: LocalDb, programId: string, today: string) {
  await clearPlanned(db, programId, today)
  await save(db, 'programs', programId, { active: false })
}

async function clearPlanned(db: LocalDb, programId: string, from: string) {
  const rows = alive(await db.scheduled_sessions.where('program_id').equals(programId).toArray())
  await remove(
    db,
    rows
      .filter((s) => s.scheduled_on >= from && s.status === 'planned' && !s.workout_id)
      .map((s) => ({ table: 'scheduled_sessions' as const, id: s.id })),
  )
}

/** Keeps the current program planned four weeks ahead. Safe to call on every visit. */
export async function extendSchedule(db: LocalDb, today: string) {
  const program = alive(await db.programs.toArray()).find((p) => p.user_id !== null && p.active)
  if (!program || !program.weekdays.length) return
  const through = addDays(today, SCHEDULE_WEEKS * 7 - 1)
  const from = program.scheduled_through && program.scheduled_through >= today ? addDays(program.scheduled_through, 1) : today
  if (from > addDays(today, (SCHEDULE_WEEKS - 1) * 7)) return
  const routines = await programRoutines(db, program.id)
  const rows = alive(await db.scheduled_sessions.where('program_id').equals(program.id).toArray()).sort((a, b) =>
    a.scheduled_on.localeCompare(b.scheduled_on),
  )
  const lastRoutine = rows.filter((r) => r.scheduled_on < from && r.routine_id).at(-1)?.routine_id
  const lastIndex = routines.findIndex((r) => r.id === lastRoutine)
  const startedOn = ((await db.meta.get(`start:${program.id}`))?.value as string | undefined) ?? rows[0]?.scheduled_on ?? today
  for (const p of planSessions({
    programId: program.id,
    routineCount: routines.length,
    weekdays: program.weekdays,
    from,
    through,
    startIndex: lastIndex + 1,
    startedOn,
    deloadEveryWeeks: program.deload_every_weeks,
  })) {
    const existing = await db.scheduled_sessions.get(p.id)
    if (existing && !existing.deleted_at) continue
    if (existing?.workout_id) continue
    await put(db, 'scheduled_sessions', {
      id: p.id,
      program_id: program.id,
      routine_id: routines[p.routineIndex]!.id,
      workout_id: null,
      scheduled_on: p.date,
      original_on: null,
      status: 'planned',
      is_deload: p.isDeload,
    })
  }
  await save(db, 'programs', program.id, { scheduled_through: through })
}

export async function reschedule(db: LocalDb, id: string, date: string) {
  const row = await db.scheduled_sessions.get(id)
  if (!row) return
  await save(db, 'scheduled_sessions', id, { scheduled_on: date, original_on: row.original_on ?? row.scheduled_on, status: 'planned' })
}

export const scheduleRoutine = (db: LocalDb, routineId: string, date: string, programId: string | null = null) =>
  create(db, 'scheduled_sessions', { routine_id: routineId, program_id: programId, scheduled_on: date })

export const duplicateRoutine = async (db: LocalDb, routineId: string) => {
  const source = await db.routines.get(routineId)
  return copyRoutine(db, routineId, { name: `${source?.name ?? 'Routine'} copy`.slice(0, 120), program_id: null })
}

export async function deleteRoutine(db: LocalDb, routineId: string) {
  const lines = await db.routine_exercises.where('routine_id').equals(routineId).toArray()
  const planned = (await db.scheduled_sessions.where('routine_id').equals(routineId).toArray()).filter(
    (s) => s.status === 'planned' && !s.workout_id,
  )
  return remove(db, [
    { table: 'routines', id: routineId },
    ...lines.map((l) => ({ table: 'routine_exercises' as const, id: l.id })),
    ...planned.map((l) => ({ table: 'scheduled_sessions' as const, id: l.id })),
  ])
}

export async function deleteProgram(db: LocalDb, programId: string) {
  const undos = [await remove(db, [{ table: 'programs', id: programId }])]
  for (const r of await programRoutines(db, programId)) undos.push(await deleteRoutine(db, r.id))
  return async () => {
    for (const u of undos) await u()
  }
}

export async function saveRoutineFromWorkout(db: LocalDb, workoutId: string, name: string) {
  const routine = await create(db, 'routines', { name })
  const rows: Local<'routine_exercises'>[] = []
  for (const { exercise: we, sets } of await workoutDetail(db, workoutId)) {
    if (!we.exercise_id) continue
    const t = we.target as unknown as Target
    rows.push(
      draft(db, 'routine_exercises', {
        routine_id: routine.id,
        exercise_id: we.exercise_id,
        position: rows.length,
        set_method: we.set_method,
        group_key: we.group_key,
        sets: Math.max(1, sets.filter((s) => s.kind !== 'warmup' && s.kind !== 'drop').length),
        warmup_sets: Math.min(10, sets.filter((s) => s.kind === 'warmup').length),
        reps_min: t.reps_min ?? null,
        reps_max: t.reps_max ?? null,
        duration_seconds: t.duration_seconds ?? null,
        distance_m: t.distance_m ?? null,
        interval_seconds: t.interval_seconds ?? null,
        target_rir: t.target_rir ?? null,
        tempo: t.tempo ?? '',
        increment_kg: t.increment_kg ?? null,
        rest_seconds: we.rest_seconds,
      }),
    )
  }
  await createMany(db, 'routine_exercises', rows)
  return routine
}
