import type { Exercise, Program, Profile } from '../data/types.ts'
import { DISCIPLINES, type Discipline } from './training.ts'

export interface Suggestion {
  program: Program
  score: number
  reasons: string[]
  cautions: string[]
}

const LEVEL = { beginner: 0, intermediate: 1, advanced: 2 } as Record<string, number>

/** Ranks starter programs against the profile and says why. Nothing is hidden, only ordered. */
export function suggestPrograms(programs: Program[], profile: Profile): Suggestion[] {
  const own = new Set(profile.equipment)
  return programs
    .map((program) => {
      const reasons: string[] = []
      const cautions: string[] = []
      let score = 0
      if (profile.disciplines.includes(program.discipline)) {
        score += 4
        reasons.push(`Matches your interest in ${DISCIPLINES[program.discipline as Discipline].toLowerCase()}`)
      }
      // Without a stated interest, general strength is the plainest place to begin.
      if (!profile.disciplines.length && program.discipline === 'strength') score += 1
      const gap = (LEVEL[program.experience] ?? 0) - (LEVEL[profile.experience] ?? 0)
      if (gap === 0) {
        score += 2
        reasons.push(`Written for ${program.experience} lifters`)
      } else if (gap > 0) {
        score -= gap * 2
        cautions.push(`Written for ${program.experience} lifters`)
      }
      if (program.days_per_week === profile.days_per_week) {
        score += 2
        reasons.push(`Fits ${profile.days_per_week} days a week`)
      } else if (program.days_per_week > profile.days_per_week) {
        score -= 1
        cautions.push(`Planned for ${program.days_per_week} days. On ${profile.days_per_week} days the sessions rotate more slowly`)
      }
      if (program.session_minutes <= profile.session_minutes) {
        score += 1
        reasons.push(`About ${program.session_minutes} minutes a session`)
      } else {
        score -= 1
        cautions.push(`Sessions run about ${program.session_minutes} minutes`)
      }
      if (own.size) {
        const missing = program.equipment.filter((e) => !own.has(e))
        if (missing.length) {
          score -= Math.min(4, missing.length)
          cautions.push(`Needs ${missing.join(', ')}. Substitutes are offered when you add it`)
        } else {
          score += 2
          reasons.push(program.equipment.length ? 'You have all the equipment' : 'Needs no equipment')
        }
      }
      return { program, score, reasons, cautions }
    })
    .sort((a, b) => b.score - a.score || a.program.name.localeCompare(b.program.name))
}

/** Same movement first, with equipment the person has. */
export function substitutesFor(exercise: Exercise, all: Exercise[], equipment: string[] | null): Exercise[] {
  const own = equipment?.length ? new Set(equipment) : null
  return all
    .filter(
      (e) => e.id !== exercise.id && !e.deleted_at && e.movement === exercise.movement && (!own || e.equipment.every((q) => own.has(q))),
    )
    .sort(
      (a, b) =>
        Number(b.discipline === exercise.discipline) - Number(a.discipline === exercise.discipline) ||
        Number(b.tracking === exercise.tracking) - Number(a.tracking === exercise.tracking) ||
        a.name.localeCompare(b.name),
    )
}
