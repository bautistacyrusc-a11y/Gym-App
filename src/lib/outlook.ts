import type { Goal, Measurement, Profile } from '../data/types.ts'
import type { Sex } from './body.ts'
import { daysBetween } from './dates.ts'
import { journey, speedOf, type ActivityLevel, type Journey } from './food.ts'

export type WeighIn = { date: string; kg: number }
/** Weigh-ins, one a day, the oldest first. */
export function weighIns(all: Measurement[]): WeighIn[] {
  const byDay = new Map<string, number>()
  for (const m of all.filter((m) => !m.deleted_at && m.kind === 'body_weight').sort((a, b) => a.measured_at.localeCompare(b.measured_at)))
    byDay.set(m.local_date, m.value)
  return [...byDay].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date))
}

export interface Outlook {
  now: number
  start: number
  goal: number
  reached: boolean
  plan: Journey
  /** Kilograms a week from the weigh-ins, when there are enough. */
  real: number | null
  /** The best answer to "how long?", and whether the scale or the plan gave it. */
  weeks: number | null
  measured: boolean
}
/** Joins the target, the goal weight and the scale. Null until all three are known. */
export function outlook(p: Profile, goal: Goal | undefined, weights: WeighIn[], today: string): Outlook | null {
  const last = weights.at(-1)
  if (!goal || !last || !p.kcal_target || !p.sex || !p.height_cm || !p.birth_year) return null
  const plan = journey(
    {
      sex: p.sex as Sex,
      age: Number(today.slice(0, 4)) - p.birth_year,
      height: p.height_cm,
      weight: last.kg,
      activity: (p.activity as ActivityLevel | null) ?? 'light',
    },
    p.kcal_target,
    goal.target,
  )
  const lose = goal.direction === 'decrease'
  const reached = lose ? last.kg <= goal.target + 1e-6 : last.kg >= goal.target - 1e-6
  const since = p.food_set_on ?? goal.starts_on
  const real = speedOf(weights.filter((w) => w.date >= since && daysBetween(w.date, today) <= 28))?.perWeek ?? null
  // A scale that hardly moves, or moves the wrong way, cannot tell when the goal is reached.
  const moving = real !== null && (lose ? real < -0.05 : real > 0.05)
  const weeks = moving ? Math.max(1, Math.round((goal.target - last.kg) / real)) : plan.weeks
  return { now: last.kg, start: goal.baseline ?? last.kg, goal: goal.target, reached, plan, real, weeks, measured: moving }
}
export const weeksText = (n: number) => `${n} ${n === 1 ? 'week' : 'weeks'}`
