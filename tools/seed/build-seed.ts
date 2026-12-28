/** Generates worker/catalog.json from data/*. The output is repeatable: ids are derived from names. */
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { v5 as uuidv5 } from 'uuid'
import { programs } from '../../data/programs.ts'
import { list, readTsv, root } from './tsv.ts'

const NAMESPACE = '6f0d1d0e-6a53-4a0e-9d38-0b6f4f1c2a77'
const id = (key: string) => uuidv5(key, NAMESPACE)

type Value = string | number | boolean | null | string[] | number[]
const tables: Record<string, Record<string, Value>[]> = {}
const upsert = (table: string, rows: Record<string, Value>[]) => (tables[table] = rows)

// Muscles ------------------------------------------------------------------------------------
const groups = readTsv('muscle-groups.tsv')
const muscles = readTsv('muscles.tsv')
const midline = new Set(['diaphragm', 'linea-alba', 'arytenoid-transverse'])
upsert(
  'muscle_groups',
  groups.map((g) => ({
    id: g.id!,
    anatomical_name: g.anatomical!,
    common_name: g.common!,
    region: g.region!,
    function: g.function!,
  })),
)
upsert(
  'muscles',
  muscles.map((m) => ({
    id: m.id!,
    group_id: m.group || null,
    anatomical_name: m.anatomical!,
    common_name: m.common!,
    region: m.region!,
    layer: Number(m.layer),
    function: m.function!,
    tissue: m.function!.startsWith('Connective') ? 'connective' : 'muscle',
    sides: midline.has(m.id!) ? ['midline'] : ['left', 'right'],
  })),
)

// Exercises ----------------------------------------------------------------------------------
const muscleIds = new Set(muscles.map((m) => m.id!))
const groupIds = new Set(groups.map((g) => g.id!))
const exercises = readTsv('exercises.tsv')
const byName = new Map(exercises.map((e) => [e.name!, e]))
if (byName.size !== exercises.length) throw new Error('duplicate exercise name')

upsert(
  'exercises',
  exercises.map((e) => {
    const flags = e.flags!.split(' ').filter(Boolean)
    return {
      id: id(`exercise:${e.name}`),
      user_id: null,
      name: e.name!,
      aliases: list(e.aliases),
      discipline: e.discipline!,
      movement: e.movement!,
      equipment: list(e.equipment),
      tracking: e.tracking!,
      load_basis: e.basis!,
      implement: e.implement!,
      per_side: flags.includes('side'),
      competition_lift: flags.find((f) => f.startsWith('comp:'))?.slice(5) ?? null,
      instructions: e.instructions!,
    }
  }),
)

const roles = exercises.flatMap((e) =>
  (['primary', 'assisting'] as const).flatMap((role) =>
    list(e[role]).map((target) => {
      if (!muscleIds.has(target) && !groupIds.has(target)) throw new Error(`${e.name}: unknown muscle ${target}`)
      return {
        id: id(`role:${e.name}:${target}`),
        user_id: null,
        exercise_id: id(`exercise:${e.name}`),
        muscle_id: muscleIds.has(target) ? target : null,
        group_id: muscleIds.has(target) ? null : target,
        role,
      }
    }),
  ),
)
if (new Set(roles.map((r) => r.id)).size !== roles.length) throw new Error('a muscle is listed twice on one exercise')
upsert('exercise_muscles', roles)

// Programs -----------------------------------------------------------------------------------
upsert(
  'programs',
  programs.map((p) => ({
    id: id(`program:${p.name}`),
    user_id: null,
    name: p.name,
    discipline: p.discipline,
    split: p.split,
    experience: p.experience,
    days_per_week: p.days,
    session_minutes: p.minutes,
    equipment: p.equipment,
    summary: p.summary,
    progression: p.progression,
    deload_every_weeks: p.deloadEvery ?? null,
  })),
)
upsert(
  'routines',
  programs.flatMap((p) =>
    p.sessions.map((s, position) => ({
      id: id(`routine:${p.name}:${s.name}`),
      user_id: null,
      program_id: id(`program:${p.name}`),
      position,
      name: s.name,
      notes: s.notes ?? '',
    })),
  ),
)

function parseLine(line: string, routine: string, position: number): Record<string, Value> {
  const [name, method, sets, amount, rest, extras = ''] = line.split('|').map((x) => x.trim())
  if (!byName.has(name!)) throw new Error(`${routine}: unknown exercise "${name}"`)
  const row: Record<string, Value> = {
    id: id(`line:${routine}:${position}:${name}`),
    user_id: null,
    routine_id: id(`routine:${routine}`),
    exercise_id: id(`exercise:${name}`),
    position,
    set_method: method!,
    group_key: null,
    sets: Number(sets),
    warmup_sets: 0,
    reps_min: null,
    reps_max: null,
    duration_seconds: null,
    distance_m: null,
    interval_seconds: null,
    rest_seconds: Number(rest),
    target_rir: null,
    tempo: '',
    increment_kg: null,
    notes: '',
  }
  let m: RegExpMatchArray | null
  if ((m = amount!.match(/^(\d+)s$/))) row.duration_seconds = Number(m[1])
  else if ((m = amount!.match(/^([\d.]+)(km|m)$/))) row.distance_m = Number(m[1]) * (m[2] === 'km' ? 1000 : 1)
  else if ((m = amount!.match(/^(\d+)(?:-(\d+))?$/))) {
    row.reps_min = Number(m[1])
    row.reps_max = Number(m[2] ?? m[1])
  } else throw new Error(`${routine}: cannot read "${amount}"`)

  const [flags, note] = extras.split('note=')
  row.notes = note?.trim() ?? ''
  for (const part of flags!.split(' ').filter(Boolean)) {
    const [k, v] = part.split('=')
    if (k === 'w') row.warmup_sets = Number(v)
    else if (k === 'rir') row.target_rir = Number(v)
    else if (k === 'inc') row.increment_kg = Number(v)
    else if (k === 'tempo') row.tempo = v!
    else if (k === 'g') row.group_key = v!
    else if (k === 'every') row.interval_seconds = Number(v)
    else throw new Error(`${routine}: unknown extra "${part}"`)
  }
  return row
}
upsert(
  'routine_exercises',
  programs.flatMap((p) => p.sessions.flatMap((s) => s.lines.map((l, i) => parseLine(l, `${p.name}:${s.name}`, i)))),
)

const disciplines = new Set(exercises.map((e) => e.discipline))
for (const d of disciplines) if (!programs.some((p) => p.discipline === d)) throw new Error(`no starter program for ${d}`)

// The Worker loads the catalog again when this value changes.
const version = createHash('sha256').update(JSON.stringify(tables)).digest('hex').slice(0, 16)
writeFileSync(join(root, 'worker', 'catalog.json'), JSON.stringify({ version, tables }) + '\n')
console.log(`${muscles.length} muscles, ${exercises.length} exercises, ${roles.length} roles, ${programs.length} programs`)
