/** Local writes. Every change lands in IndexedDB first and is queued for sync in the same step. */
import type { LocalDb } from './db.ts'
import type { Local, ServerRow, SyncTable } from './types.ts'

type Bookkeeping = 'version' | 'last_mutation' | 'created_at' | 'updated_at' | 'deleted_at' | 'user_id'
export type Fields<T extends SyncTable> = Omit<ServerRow<T>, Bookkeeping>

type Defaults = { [T in SyncTable]?: Partial<Fields<T>> }
const DEFAULTS: Defaults = {
  exercises: { aliases: [], equipment: [], implement: '', per_side: false, competition_lift: null, instructions: '', load_basis: 'total' },
  exercise_muscles: { muscle_id: null, group_id: null },
  programs: {
    source_program_id: null,
    split: 'custom',
    experience: 'beginner',
    days_per_week: 3,
    session_minutes: 60,
    equipment: [],
    summary: '',
    progression: '',
    deload_every_weeks: null,
    active: false,
    weekdays: [],
    scheduled_through: null,
  },
  routines: { program_id: null, position: 0, notes: '' },
  routine_exercises: {
    position: 0,
    set_method: 'straight',
    group_key: null,
    sets: 3,
    warmup_sets: 0,
    reps_min: null,
    reps_max: null,
    duration_seconds: null,
    distance_m: null,
    interval_seconds: null,
    rest_seconds: null,
    target_rir: null,
    tempo: '',
    increment_kg: null,
    notes: '',
    load_kg: null,
    load_set_at: null,
  },
  workouts: {
    routine_id: null,
    program_id: null,
    status: 'active',
    finished_at: null,
    notes: '',
    plan: {},
    timezone: 'UTC',
    paused_at: null,
    paused_ms: null,
  },
  scheduled_sessions: {
    program_id: null,
    routine_id: null,
    workout_id: null,
    original_on: null,
    status: 'planned',
    is_deload: false,
    notes: '',
  },
  workout_exercises: {
    exercise_id: null,
    position: 0,
    implement: '',
    per_side: false,
    competition_lift: null,
    muscles: [],
    target: {},
    set_method: 'straight',
    group_key: null,
    rest_seconds: null,
    event_rules: '',
    notes: '',
  },
  sets: {
    position: 0,
    kind: 'working',
    status: 'planned',
    done_at: null,
    load_value: null,
    load_unit: 'kg',
    load_kg: null,
    load_basis: 'total',
    reps: null,
    duration_ms: null,
    distance_value: null,
    distance_unit: 'm',
    distance_m: null,
    height_cm: null,
    side: null,
    implement_count: null,
    rounds: null,
    work_seconds: null,
    interval_rest_seconds: null,
    splits_ms: [],
    drops: null,
    success: null,
    sequence: '',
    rpe: null,
    rir: null,
    tempo: '',
    note: '',
  },
  measurements: { note: '' },
  goals: {
    exercise_id: null,
    muscle_id: null,
    group_id: null,
    measurement_kind: null,
    min_reps: null,
    load_kg: null,
    load_basis: null,
    distance_m: null,
    baseline: null,
    tolerance: null,
    due_on: null,
    archived: false,
  },
  foods: { portion: 'portion', protein_g: 0, carbs_g: 0, fat_g: 0, shared: false },
  food_entries: { picture: '', grams: null, protein_g: 0, carbs_g: 0, fat_g: 0 },
  saved_meals: { items: [] },
}

export const newId = () => crypto.randomUUID()

/** Builds a full row that has never been on the server (version 0). */
export function draft<T extends SyncTable>(db: LocalDb, table: T, fields: Partial<Fields<T>>): Local<T> {
  const now = new Date().toISOString()
  return {
    id: newId(),
    ...DEFAULTS[table],
    ...fields,
    user_id: db.userId,
    version: 0,
    last_mutation: newId(),
    created_at: now,
    updated_at: now,
    deleted_at: null,
    _state: 'pending',
    _sent: [],
  } as unknown as Local<T>
}

export async function create<T extends SyncTable>(db: LocalDb, table: T, fields: Partial<Fields<T>>): Promise<Local<T>> {
  const row = draft(db, table, fields)
  await db.synced(table).add(row)
  onWrite()
  return row
}

export async function createMany<T extends SyncTable>(db: LocalDb, table: T, rows: Local<T>[]) {
  await db.synced(table).bulkAdd(rows)
  onWrite()
}

/** Updates one owned row. Shared catalog rows are read-only and are refused here. */
export async function save<T extends SyncTable>(
  db: LocalDb,
  table: T,
  id: string,
  patch: Partial<Fields<T>> & { deleted_at?: string | null },
) {
  await db.transaction('rw', db.synced(table), async () => {
    const row = await db.synced(table).get(id)
    if (!row) throw new Error('This record is no longer on this device.')
    if (row.user_id !== db.userId) throw new Error('Shared content is read-only. Make a copy first.')
    await db.synced(table).put({
      ...row,
      ...patch,
      last_mutation: newId(),
      updated_at: new Date().toISOString(),
      // An unresolved conflict stays visible until the person picks a side.
      _state: row._state === 'conflict' ? 'conflict' : 'pending',
    } as Local<T>)
  })
  onWrite()
}

/** Creates the row, or revives and overwrites it when the id already exists (derived ids). */
export async function put<T extends SyncTable>(db: LocalDb, table: T, fields: Partial<Fields<T>> & { id: string }) {
  if (await db.synced(table).get(fields.id)) await save(db, table, fields.id, { ...fields, deleted_at: null })
  else await create(db, table, fields)
}

type Ref = { table: SyncTable; id: string }
/** Marks rows as deleted and returns a function that brings exactly those rows back. */
export async function remove(db: LocalDb, refs: Ref[]): Promise<() => Promise<void>> {
  const at = new Date().toISOString()
  const done: Ref[] = []
  for (const r of refs) {
    const row = await db.synced(r.table).get(r.id)
    if (!row || row.deleted_at) continue
    await save(db, r.table, r.id, { deleted_at: at })
    done.push(r)
  }
  return async () => {
    for (const r of done) await save(db, r.table, r.id, { deleted_at: null })
  }
}

export const alive = <R extends { deleted_at: string | null }>(rows: R[]) => rows.filter((r) => !r.deleted_at)
export const byPosition = <R extends { position: number; id: string }>(rows: R[]) =>
  rows.sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))

let listener: () => void = () => {}
export function setWriteListener(fn: () => void) {
  listener = fn
}
function onWrite() {
  listener()
}
