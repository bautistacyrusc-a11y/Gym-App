import type { SetRow, Tracking, LoadBasis, WorkoutExercise } from '../data/types.ts'
import {
  displayDistance,
  displayLoad,
  formatClock,
  formatDuration,
  formatNumber,
  formatPace,
  type DistanceUnit,
  type LoadUnit,
} from './units.ts'

export type Field = 'load' | 'reps' | 'distance' | 'duration' | 'rounds' | 'work' | 'rest'
export type AdvancedField = 'height' | 'side' | 'implements' | 'splits' | 'drops' | 'success' | 'sequence' | 'tempo' | 'basis'

interface TrackingSpec {
  label: string
  fields: Field[]
  /** All of these are needed before a set can be marked done. */
  required: Field[]
  /** At least one of these is needed. */
  anyOf?: Field[]
  advanced: AdvancedField[]
  /** Shows "made" and "miss" instead of a single Done control. */
  judged?: boolean
}

export const TRACKING: Record<Tracking, TrackingSpec> = {
  load_reps: { label: 'Load and reps', fields: ['load', 'reps'], required: ['load', 'reps'], advanced: ['side', 'tempo', 'implements'] },
  bodyweight_reps: {
    label: 'Bodyweight reps, with added or assisted load',
    fields: ['load', 'reps'],
    required: ['reps'],
    advanced: ['basis', 'side', 'tempo'],
  },
  reps: { label: 'Reps only', fields: ['reps'], required: ['reps'], advanced: ['side', 'tempo'] },
  hold: { label: 'Timed hold', fields: ['load', 'duration'], required: ['duration'], advanced: ['side'] },
  carry: {
    label: 'Carry: load, distance and time',
    fields: ['load', 'distance', 'duration'],
    required: ['load', 'distance'],
    advanced: ['drops', 'splits', 'height'],
  },
  event_load: {
    label: 'Event load, made or missed',
    fields: ['load', 'reps'],
    required: ['load', 'reps'],
    advanced: ['height', 'drops', 'splits'],
    judged: true,
  },
  attempt: {
    label: 'Competition attempt, made or missed',
    fields: ['load', 'reps'],
    required: ['load', 'reps'],
    advanced: ['sequence', 'tempo'],
    judged: true,
  },
  distance_time: {
    label: 'Distance and time',
    fields: ['distance', 'duration'],
    required: [],
    anyOf: ['distance', 'duration'],
    advanced: ['splits'],
  },
  rounds: {
    label: 'Rounds with work and rest',
    fields: ['rounds', 'work', 'rest'],
    required: ['rounds'],
    advanced: ['side', 'implements'],
  },
  mobility: { label: 'Reps or hold per side', fields: ['reps', 'duration'], required: [], anyOf: ['reps', 'duration'], advanced: ['side'] },
}

export const DISCIPLINES = {
  strength: 'General strength and powerbuilding',
  bodybuilding: 'Bodybuilding',
  powerlifting: 'Powerlifting',
  weightlifting: 'Olympic weightlifting',
  strongman: 'Strongman',
  calisthenics: 'Calisthenics',
  functional: 'Functional and kettlebell',
  endurance: 'Endurance and conditioning',
  mobility: 'Mobility and flexibility',
} as const
export type Discipline = keyof typeof DISCIPLINES

/** The same disciplines, named after what a person wants. */
export const STYLES: Record<Discipline, string> = {
  strength: 'Get stronger',
  bodybuilding: 'Build muscle',
  powerlifting: 'Powerlifting',
  weightlifting: 'Olympic lifting',
  strongman: 'Strongman',
  calisthenics: 'Bodyweight',
  functional: 'Kettlebells',
  endurance: 'Cardio',
  mobility: 'Stretching',
}

export const SPLITS = {
  full_body: 'Full body',
  upper_lower: 'Upper/lower',
  push_pull_legs: 'Push, pull, legs',
  body_part: 'Body part',
  custom: 'Custom',
} as const

export const SET_METHODS: Record<string, { label: string; help: string }> = {
  straight: { label: 'Straight sets', help: 'The same load and rep target on every set.' },
  pyramid: { label: 'Pyramid', help: 'Add load and do fewer reps on each set.' },
  top_backoff: { label: 'Top set and back-offs', help: 'One heavy set first, then lighter sets, usually about 90% of it.' },
  drop: { label: 'Drop set', help: 'After the last set, cut the load and continue straight away.' },
  superset: { label: 'Superset', help: 'Two exercises back to back. Rest after both.' },
  circuit: { label: 'Circuit', help: 'Several exercises in a row. Rest after the last one.' },
  hold: { label: 'Timed holds', help: 'Hold a position for time instead of counting reps.' },
  amrap: { label: 'AMRAP', help: 'As many reps or rounds as possible in the time given.' },
  emom: { label: 'EMOM', help: 'Every minute on the minute. Start a set each time the interval begins and rest for what is left.' },
  interval: { label: 'Intervals', help: 'Repeats of work with timed rest between them.' },
  attempts: { label: 'Attempts', help: 'Single lifts judged as made or missed, as in a meet.' },
}

export const SET_KINDS: Record<string, { label: string; short: string; help: string }> = {
  working: { label: 'Working', short: '', help: 'Counts toward sets, records and goals.' },
  warmup: { label: 'Warm-up', short: 'W', help: 'Never counts toward working sets or records.' },
  drop: { label: 'Drop', short: 'D', help: 'Lighter continuation of the set before it.' },
  failure: { label: 'Failure', short: 'F', help: 'Taken until no further rep was possible.' },
  backoff: { label: 'Back-off', short: 'B', help: 'Lighter set after a top set.' },
}

export const isWorking = (s: Pick<SetRow, 'kind' | 'status' | 'deleted_at'>) => s.status === 'done' && s.kind !== 'warmup' && !s.deleted_at

export function loadLabel(basis: string, unit: LoadUnit): string {
  if (basis === 'per_hand') return `${unit} per hand`
  if (basis === 'added') return `+${unit}`
  if (basis === 'assisted') return `${unit} assist`
  return unit
}
export const BASIS_LABEL: Record<LoadBasis, string> = {
  total: 'Total load',
  per_hand: 'Load per hand',
  added: 'Bodyweight plus added load',
  assisted: 'Bodyweight minus assistance',
  none: 'No load',
}

/** Endurance work reads in km or mi. Carries and sleds read in metres. */
export const distanceUnitFor = (tracking: string, setting: 'km' | 'mi'): DistanceUnit => (tracking === 'distance_time' ? setting : 'm')

export function hasField(s: SetRow, f: Field): boolean {
  if (f === 'load') return s.load_kg !== null
  if (f === 'reps') return s.reps !== null
  if (f === 'distance') return s.distance_m !== null
  if (f === 'duration') return s.duration_ms !== null
  if (f === 'rounds') return s.rounds !== null
  if (f === 'work') return s.work_seconds !== null
  return s.interval_rest_seconds !== null
}
const FIELD_NAMES: Record<Field, string> = {
  load: 'a load',
  reps: 'reps',
  distance: 'a distance',
  duration: 'a time',
  rounds: 'rounds',
  work: 'work time',
  rest: 'rest time',
}
/** Explains what is still needed before a set can be marked done, or returns null. */
export function missingFields(s: SetRow, tracking: string): string | null {
  const spec = TRACKING[tracking as Tracking]
  const missing = spec.required.filter((f) => !hasField(s, f))
  if (missing.length) return `Enter ${missing.map((f) => FIELD_NAMES[f]).join(' and ')} first.`
  if (spec.anyOf && !spec.anyOf.some((f) => hasField(s, f))) return `Enter ${spec.anyOf.map((f) => FIELD_NAMES[f]).join(' or ')} first.`
  return null
}

export function formatLoad(s: SetRow, unit: LoadUnit): string {
  const v = displayLoad(s, unit)
  if (v === null) return ''
  const n = formatNumber(v)
  if (s.load_basis === 'per_hand') return `${n} ${unit} per hand`
  if (s.load_basis === 'added') return v === 0 ? 'Bodyweight' : `Bodyweight +${n} ${unit}`
  if (s.load_basis === 'assisted') return `${n} ${unit} assist`
  return `${n} ${unit}`
}

/** One readable line for a logged set, for example "40 kg per hand · 20 m · 18 s". */
export function formatSet(s: SetRow, tracking: string, units: { load: LoadUnit; distance: 'km' | 'mi' }, compact = false): string {
  const parts: string[] = []
  const load = s.load_kg !== null ? (compact ? formatNumber(displayLoad(s, units.load)!) : formatLoad(s, units.load)) : ''
  if (s.reps !== null) {
    if (load) parts.push(`${load} × ${s.reps}`)
    else if (tracking === 'bodyweight_reps' && !compact) parts.push(`Bodyweight × ${s.reps}`)
    else parts.push(compact ? `× ${s.reps}` : `${s.reps} reps`)
  } else if (load) parts.push(load)
  if (s.distance_m !== null) {
    const u = distanceUnitFor(tracking, units.distance)
    parts.push(`${formatNumber(displayDistance(s, u)!)} ${u}`)
  }
  if (s.rounds !== null) parts.push(`${formatNumber(s.rounds)} rounds`)
  if (s.duration_ms !== null) parts.push(formatDuration(s.duration_ms))
  if (s.work_seconds !== null) parts.push(`${formatClock(s.work_seconds * 1000)} work`)
  if (s.interval_rest_seconds !== null) parts.push(`${formatClock(s.interval_rest_seconds * 1000)} rest`)
  if (!compact) {
    if (tracking === 'distance_time' && s.distance_m && s.duration_ms) parts.push(formatPace(s.duration_ms, s.distance_m, units.distance))
    if (s.height_cm !== null) parts.push(`${formatNumber(s.height_cm)} cm high`)
    if (s.sequence) parts.push(s.sequence)
    if (s.side === 'left' || s.side === 'right') parts.push(s.side)
    if (s.drops) parts.push(`${s.drops} ${s.drops === 1 ? 'drop' : 'drops'}`)
    if (s.rpe !== null) parts.push(`RPE ${s.rpe}`)
    if (s.rir !== null) parts.push(`${s.rir} more possible`)
  }
  if (s.success === false) parts.push('missed')
  return parts.join(' · ')
}

export interface TargetLike {
  sets?: number
  reps_min?: number | null
  reps_max?: number | null
  duration_seconds?: number | null
  distance_m?: number | null
  target_rir?: number | null
  interval_seconds?: number | null
  tempo?: string
  all_out?: 'full' | 'safe' | null
}

/** What to do, in plain words: 3 sets of 8 to 12 reps. */
export function planText(t: TargetLike): string {
  const amount =
    t.reps_min != null
      ? `${t.reps_max != null && t.reps_max !== t.reps_min ? `${t.reps_min} to ${t.reps_max}` : t.reps_min} ${t.reps_max === 1 || (t.reps_max == null && t.reps_min === 1) ? 'rep' : 'reps'}`
      : t.distance_m != null
        ? t.distance_m >= 1000
          ? `${formatNumber(t.distance_m / 1000)} km`
          : `${formatNumber(t.distance_m)} m`
        : t.duration_seconds != null
          ? formatDuration(t.duration_seconds * 1000)
          : ''
  if (!t.sets) return amount
  const sets = `${t.sets} ${t.sets === 1 ? 'set' : 'sets'}`
  return amount ? `${sets} of ${amount}` : sets
}

/** The rest of the plan for an exercise: how hard, how often and how fast. */
export function planHints(t: TargetLike): string[] {
  const out: string[] = []
  if (t.all_out && t.target_rir && (t.sets ?? 1) > 1) out.push(`First sets: stop when you could still do about ${t.target_rir} more.`)
  if (t.all_out === 'full') out.push('Last set: go until you cannot do another good rep.')
  else if (t.all_out) out.push('Last set: go until only one good rep is left. Use safety bars or a spotter.')
  else if (t.target_rir != null)
    out.push(t.target_rir === 0 ? 'Go until you cannot do another good rep.' : `Stop when you could still do about ${t.target_rir} more.`)
  if (t.interval_seconds) out.push(`Start a set every ${formatDuration(t.interval_seconds * 1000)}.`)
  if (t.tempo) out.push(`Tempo ${t.tempo}: seconds down, pause, up, pause.`)
  return out
}

/** A1, A2, B1 labels for grouped exercises. */
export function groupLabels(exercises: Pick<WorkoutExercise, 'id' | 'group_key'>[]): Map<string, string> {
  const counts = new Map<string, number>()
  const out = new Map<string, string>()
  for (const e of exercises) {
    if (!e.group_key) continue
    const n = (counts.get(e.group_key) ?? 0) + 1
    counts.set(e.group_key, n)
    out.set(e.id, `${e.group_key}${n}`)
  }
  return out
}
