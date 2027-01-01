import type { RoutineLine } from '../data/queries.ts'
import type { Exercise, MuscleRole, RoutineExercise } from '../data/types.ts'
import { NO_EQUIPMENT } from './aims.ts'
import { commonFirst } from './common.ts'
import { PARTS, type Part } from './parts.ts'

/** What today's session becomes. The plan itself never changes. */
export interface Adapted {
  lines: RoutineLine[]
  /** What was changed, in plain words. */
  notes: string[]
  /** Share of the usual weights. */
  share: number
  /** Half of the sets, as in an easy week. */
  easy: boolean
}
const same = (lines: RoutineLine[]): Adapted => ({ lines, notes: [], share: 1, easy: false })
const list = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1')

const CHANGE = 60
const WARMUP = 75
/** About how long an exercise takes, with its rests. Partners of a superset share one rest. */
function secondsOf({ line, exercise }: RoutineLine, shares: boolean): number {
  const sets = line.sets ?? 3
  const sides = exercise.per_side ? 2 : 1
  const work =
    line.duration_seconds ??
    (line.distance_m ? line.distance_m * (exercise.tracking === 'distance_time' ? 0.36 : 1) : (line.reps_max ?? line.reps_min ?? 10) * 4)
  if (line.interval_seconds) return sets * line.interval_seconds + CHANGE
  return sets * (work * sides + (shares ? 15 : (line.rest_seconds ?? 90))) + (line.warmup_sets ?? 0) * WARMUP + CHANGE
}
export function minutesOf(lines: RoutineLine[]): number {
  const total = lines.reduce((n, l, i) => n + secondsOf(l, !!l.line.group_key && lines[i + 1]?.line.group_key === l.line.group_key), 0)
  return Math.max(1, Math.round(total / 60))
}

/** A superset that lost its partner is an ordinary exercise again. */
const ungroup = (lines: RoutineLine[]) =>
  lines.map((l) =>
    l.line.group_key && lines.filter((x) => x.line.group_key === l.line.group_key).length < 2
      ? { ...l, line: { ...l.line, group_key: null, set_method: 'straight' } }
      : l,
  )

/** The first exercises matter most, so sets and exercises go from the end. */
export function inMinutes(lines: RoutineLine[], minutes: number): Adapted {
  let out = [...lines]
  const over = () => minutesOf(out) > minutes
  const cut = (i: number, to: number) => {
    const l = out[i]!
    if ((l.line.sets ?? 3) > to) out[i] = { ...l, line: { ...l.line, sets: to } }
  }
  for (let i = out.length - 1; i > 0 && over(); i--) cut(i, 2)
  const gone: string[] = []
  while (over() && out.length > 1) {
    gone.unshift(out.at(-1)!.exercise.name)
    out = ungroup(out.slice(0, -1))
  }
  if (over()) cut(0, 2)
  const fewer = out.filter((l) => (l.line.sets ?? 3) < (lines.find((x) => x.line.id === l.line.id)!.line.sets ?? 3)).length
  const notes = [
    ...(fewer ? [`Fewer sets for ${fewer === 1 ? 'one exercise' : `${fewer} exercises`}.`] : []),
    ...(gone.length ? [`Left out today: ${list(gone)}.`] : []),
    ...(fewer || gone.length
      ? ['Your most important exercises come first, so they stay.']
      : [`Your workout already fits. It takes about ${minutesOf(lines)} minutes.`]),
  ]
  return { ...same(out), notes }
}

/** What trains nearly the same when there is nothing for the same movement. */
const NEAR: Record<string, string[]> = {
  squat: ['lunge'],
  lunge: ['squat'],
  hinge: ['hip extension'],
  'hip extension': ['hinge'],
  'knee extension': ['squat', 'lunge'],
  'knee flexion': ['hip extension', 'hinge'],
  'hip abduction': ['hip extension'],
  'horizontal press': ['vertical press'],
  'vertical press': ['shoulder raise'],
  'chest fly': ['horizontal press'],
  'shoulder raise': ['vertical press'],
  'elbow extension': ['horizontal press'],
  'horizontal pull': ['vertical pull'],
  'vertical pull': ['horizontal pull'],
  'trunk flexion': ['trunk stability'],
  'trunk stability': ['trunk flexion'],
}
/** Too hard to hand to someone who did not choose them. */
const HARD = /pistol|nordic|lever|handstand|muscle-up|planche|l-sit/i
/** Possible for some, so these only come up when nothing easier is there. */
const STRONG = /^(pull-up|chin-up|dip|pike push-up)$/i
const GYM = ['strength', 'bodybuilding', 'powerlifting', 'calisthenics']
/** The muscle groups an exercise works most. */
export type Works = (exerciseId: string) => string[]
/** How much two exercises work the same muscles, from 0 to 1. */
function alike(a: string[], b: string[]): number {
  const both = new Set(a.filter((g) => b.includes(g))).size
  return both ? both / new Set([...a, ...b]).size : 0
}
const REPS = ['load_reps', 'bodyweight_reps', 'reps']
const HELD = ['hold', 'mobility']

function swapFor(
  exercise: Exercise,
  all: Exercise[],
  used: Set<string>,
  works: Works,
  fits: (e: Exercise) => boolean,
): Exercise | undefined {
  const kind = [REPS, HELD].find((k) => k.includes(exercise.tracking))
  const free = all.filter(
    (e) =>
      !e.deleted_at &&
      e.id !== exercise.id &&
      !used.has(e.id) &&
      !HARD.test(e.name) &&
      // A gym lift is not replaced by a fitness or competition drill with weights.
      (!GYM.includes(exercise.discipline) || GYM.includes(e.discipline) || !e.equipment.length) &&
      fits(e) &&
      (kind ? [...REPS, ...HELD].includes(e.tracking) : e.tracking === exercise.tracking),
  )
  const near = [exercise.movement, ...(NEAR[exercise.movement] ?? [])]
  // Something with weight comes before something without, also when it is a neighbouring movement.
  const loaded = exercise.tracking === 'load_reps' ? near.map((m) => [m, true] as const) : []
  for (const [movement, heavy] of [...loaded, ...near.map((m) => [m, false] as const)]) {
    const found = free
      .filter((e) => e.movement === movement && (!heavy || e.tracking === 'load_reps' || e.load_basis === 'assisted'))
      .map((e) => ({ e, same: HELD.includes(e.tracking) ? 1 : alike(works(exercise.id), works(e.id)) }))
      // The same movement can still be for other muscles, such as a face pull next to a row.
      .filter((x) => x.same > 0)
      .sort(
        (a, b) =>
          Number(STRONG.test(a.e.name)) - Number(STRONG.test(b.e.name)) ||
          Number(b.e.tracking === exercise.tracking) - Number(a.e.tracking === exercise.tracking) ||
          b.same - a.same ||
          commonFirst(a.e, b.e),
      )[0]
    if (found) return found.e
  }
}
/** The same line for another exercise. Weights never carry over, because they would be wrong. */
function lineFor(line: RoutineExercise, from: Exercise, to: Exercise): RoutineExercise {
  const held = HELD.includes(to.tracking)
  const turns = held !== HELD.includes(from.tracking)
  return {
    ...line,
    exercise_id: to.id,
    load_kg: null,
    load_set_at: null,
    warmup_sets: to.tracking === 'load_reps' ? line.warmup_sets : 0,
    increment_kg: to.tracking === 'load_reps' && to.implement === from.implement ? line.increment_kg : null,
    ...(turns && (held ? { reps_min: null, reps_max: null, duration_seconds: 30 } : { reps_min: 8, reps_max: 15, duration_seconds: null })),
  }
}
function swapAll(
  lines: RoutineLine[],
  all: Exercise[],
  works: Works,
  needs: (e: Exercise) => boolean,
  fits: (e: Exercise, old: Exercise) => boolean,
) {
  const used = new Set(lines.map((l) => l.exercise.id))
  const out: RoutineLine[] = []
  const swapped: string[] = []
  const none: string[] = []
  for (const l of lines) {
    if (!needs(l.exercise)) {
      out.push(l)
      continue
    }
    const to = swapFor(l.exercise, all, used, works, (e) => fits(e, l.exercise))
    if (!to) {
      none.push(l.exercise.name)
      continue
    }
    used.add(to.id)
    swapped.push(`${to.name} instead of ${l.exercise.name}.`)
    out.push({ line: lineFor(l.line, l.exercise, to), exercise: to })
  }
  return { lines: ungroup(out), swapped, none }
}

/** Only exercises that work with what is there. An empty list means nothing but the floor. */
export function withEquipment(lines: RoutineLine[], all: Exercise[], equipment: string[], works: Works): Adapted {
  const own = new Set([NO_EQUIPMENT, ...equipment])
  const can = (e: Exercise) => e.equipment.every((q) => own.has(q))
  const r = swapAll(lines, all, works, (e) => !can(e), can)
  return {
    ...same(r.lines),
    notes: [
      ...r.swapped,
      ...(r.none.length ? [`Nothing here replaces ${list(r.none)}, so that waits until you are back at the gym.`] : []),
      ...(!r.swapped.length && !r.none.length ? ['You can do the whole workout with this.'] : []),
    ],
  }
}

/** Equipment that is easy to share or to find twice. */
const SHARED = ['bench', 'dumbbells', 'rack', 'platform']
export function whenTaken(lines: RoutineLine[], all: Exercise[], taken: Set<string>, equipment: string[], works: Works): Adapted {
  const own = equipment.length ? new Set([NO_EQUIPMENT, ...equipment]) : null
  const busy = (old: Exercise) => old.equipment.filter((q) => !SHARED.includes(q))
  const r = swapAll(
    lines,
    all,
    works,
    (e) => taken.has(e.id),
    (e, old) => (!own || e.equipment.every((q) => own.has(q))) && !e.equipment.some((q) => busy(old).includes(q)),
  )
  const waits = lines.filter((l) => r.none.includes(l.exercise.name))
  return {
    ...same(ungroup([...r.lines, ...waits.map((l) => ({ ...l, line: { ...l.line, group_key: null, set_method: 'straight' } }))])),
    notes: [...r.swapped, ...(waits.length ? [`${list(r.none)} moves to the end. It may be free by then.`] : [])],
  }
}

export const whenTired = (lines: RoutineLine[]): Adapted => ({
  ...same(lines),
  easy: true,
  share: 0.9,
  notes: [
    'Half the sets and about 10% less weight.',
    'You keep the habit without digging a deeper hole. Your next workout uses your normal weights.',
  ],
})

export type Away = 'two' | 'month'
export function afterBreak(lines: RoutineLine[], away: Away): Adapted {
  if (away === 'two')
    return { ...same(lines), share: 0.9, notes: ['About 10% less weight than last time. Add weight again when all your reps feel good.'] }
  return {
    ...same(lines.map((l) => ({ ...l, line: { ...l.line, sets: Math.max(1, (l.line.sets ?? 3) - 1) } }))),
    share: 0.8,
    notes: ['About 20% less weight and one set less for each exercise.', 'Build back up over the next weeks. You may feel sore at first.'],
  }
}

const part = (...ids: Part['id'][]) => ids
/** Where it hurts, and the parts of the body whose exercises are left out. */
export const SORE = {
  neck: { name: 'Neck', parts: part('shoulders', 'back') },
  shoulder: { name: 'Shoulder', parts: part('shoulders', 'chest', 'back') },
  elbow: { name: 'Elbow or wrist', parts: part('biceps', 'triceps', 'forearms', 'chest', 'back', 'shoulders') },
  back: { name: 'Lower back', parts: part('lower-back', 'glutes', 'back-thighs') },
  hip: { name: 'Hip', parts: part('glutes', 'front-thighs', 'back-thighs') },
  knee: { name: 'Knee', parts: part('front-thighs', 'back-thighs', 'calves', 'glutes') },
  ankle: { name: 'Ankle or foot', parts: part('calves', 'front-thighs', 'glutes') },
} as const
export type Sore = keyof typeof SORE

/** Leaves out everything that works the sore area, also as a helper. It never offers a replacement. */
export function without(lines: RoutineLine[], sore: Sore, groupsOf: (exerciseId: string) => string[]): Adapted {
  const groups = new Set<string>(PARTS.filter((p) => (SORE[sore].parts as readonly string[]).includes(p.id)).flatMap((p) => [...p.groups]))
  const gone = lines.filter((l) => groupsOf(l.exercise.id).some((g) => groups.has(g)))
  return {
    ...same(ungroup(lines.filter((l) => !gone.includes(l)))),
    notes: gone.length ? [`Left out today: ${list(gone.map((l) => l.exercise.name))}.`] : [],
  }
}

/** Up to four exercises for one part of the body, each a different movement when possible. */
export function forPart(p: Part, all: Exercise[], works: Works, equipment: string[]): RoutineLine[] {
  const own = equipment.length ? new Set([NO_EQUIPMENT, ...equipment]) : null
  const fits = all
    .filter(
      (e) =>
        !e.deleted_at &&
        ['load_reps', 'bodyweight_reps', 'reps', 'hold'].includes(e.tracking) &&
        GYM.includes(e.discipline) &&
        !HARD.test(e.name) &&
        (!own || e.equipment.every((q) => own.has(q))) &&
        works(e.id).some((g) => (p.groups as readonly string[]).includes(g)),
    )
    .map((e) => ({ e, share: works(e.id).filter((g) => (p.groups as readonly string[]).includes(g)).length / works(e.id).length }))
    .sort((a, b) => b.share - a.share || Number(STRONG.test(a.e.name)) - Number(STRONG.test(b.e.name)) || commonFirst(a.e, b.e))
    .map((x) => x.e)
  const first = fits.filter((e, i) => fits.findIndex((x) => x.movement === e.movement) === i)
  return [...first, ...fits.filter((e) => !first.includes(e))].slice(0, 4).map((exercise, i) => ({
    exercise,
    // There is no stored line behind it, only what a session is built from.
    line: {
      id: exercise.id,
      exercise_id: exercise.id,
      group_key: null,
      set_method: exercise.tracking === 'hold' ? 'hold' : 'straight',
      sets: 3,
      rest_seconds: 90,
      warmup_sets: i === 0 && exercise.tracking === 'load_reps' ? 1 : 0,
      ...(exercise.tracking === 'hold' ? { duration_seconds: 30 } : { reps_min: 8, reps_max: 12 }),
    } as RoutineExercise,
  }))
}

/** Muscle groups an exercise works, from its roles. */
export const groupsIn = (
  roles: Pick<MuscleRole, 'group_id' | 'muscle_id' | 'role'>[],
  groupOf: (muscleId: string) => string | null,
  only?: string,
) => roles.filter((r) => !only || r.role === only).flatMap((r) => r.group_id ?? groupOf(r.muscle_id ?? '') ?? r.muscle_id ?? [])
