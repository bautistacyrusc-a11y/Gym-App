import { round } from './units.ts'
import type { Sex } from './body.ts'
import { addDays, startOfWeek } from './dates.ts'

const poly = (c: number[], x: number) => c.reduce((sum, k) => sum * x + k, 0)
const within = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))

/** DOTS, as used by the German federation and OpenPowerlifting. Weights in kg. */
export function dots(sex: Sex, body: number, total: number): number {
  const c =
    sex === 'male'
      ? [-0.000001093, 0.0007391293, -0.1918759221, 24.0900756, -307.75076]
      : [-0.0000010706, 0.0005158568, -0.1126655495, 13.6175032, -57.96288]
  return round((total * 500) / poly(c, within(body, 40, sex === 'male' ? 210 : 150)), 1)
}
/** The first Wilks formula, which most older results use. */
export function wilks(sex: Sex, body: number, total: number): number {
  const c =
    sex === 'male'
      ? [-1.291e-8, 7.01863e-6, -0.00113732, -0.002388645, 16.2606339, -216.0475144]
      : [-9.054e-8, 4.731582e-5, -0.00930733913, 0.82112226871, -27.23842536447, 594.31747775582]
  return round((total * 500) / poly(c, within(body, 40, sex === 'male' ? 201 : 154)), 1)
}
/** Lean weight for the height, and the same as if the person were 1.80 m tall. */
export function ffmi(kg: number, cm: number, fatPercent: number) {
  const h = cm / 100
  const lean = kg * (1 - fatPercent / 100)
  const value = lean / h ** 2
  return { lean: round(lean, 1), value: round(value, 1), adjusted: round(value + 6.1 * (1.8 - h), 1) }
}

export interface Rounds {
  work: number
  rest: number
  rounds: number
}
export type Phase = 'ready' | 'work' | 'rest' | 'over'
export const READY = 10
/** Where an interval clock stands. Everything follows from the time that has passed, so a locked phone loses nothing. */
export function phaseAt({ work, rest, rounds }: Rounds, seconds: number): { phase: Phase; left: number; round: number; length: number } {
  if (seconds < READY) return { phase: 'ready', left: READY - seconds, round: 1, length: READY }
  const t = seconds - READY
  const both = work + rest
  const round = Math.floor(t / both)
  // There is no rest after the last round.
  if (round >= rounds || t >= rounds * both - rest) return { phase: 'over', left: 0, round: rounds, length: 1 }
  const at = t - round * both
  return at < work
    ? { phase: 'work', left: work - at, round: round + 1, length: work }
    : { phase: 'rest', left: both - at, round: round + 1, length: rest }
}
export const totalOf = ({ work, rest, rounds }: Rounds) => rounds * (work + rest) - rest

/**
 * Weeks in a row with at least one workout. Rest days never break it, and a week that has just begun
 * does not either.
 */
export function weeksInARow(dates: Iterable<string>, today: string, weekStart: number): number {
  const weeks = new Set([...dates].map((d) => startOfWeek(d, weekStart)))
  let week = startOfWeek(today, weekStart)
  if (!weeks.has(week)) week = addDays(week, -7)
  let n = 0
  for (; weeks.has(week); week = addDays(week, -7)) n++
  return n
}
