import type { Exercise, Program, Profile } from '../data/types.ts'
import { AIMS, NO_EQUIPMENT, SPORTS } from './aims.ts'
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
  // Between equals, the one closest to the time they have comes first.
  const spare = (s: Suggestion) => Math.abs(profile.session_minutes - s.program.session_minutes)
  const aim = AIMS[profile.main_goal ?? '']
  return programs
    .map((program) => {
      const reasons: string[] = []
      const cautions: string[] = []
      let score = 0
      const place = aim?.suits.indexOf(program.discipline as Discipline) ?? -1
      if (place >= 0) {
        score += place ? 3 : 4
        reasons.push(`Suits your goal to ${aim!.verb}`)
      } else if (aim?.suits.length && !profile.disciplines.includes(program.discipline)) score -= 6
      if (profile.disciplines.includes(program.discipline)) {
        // A chosen sport comes first, even when its program is demanding. The cautions say so.
        score += profile.main_goal === 'sport' && SPORTS.includes(program.discipline as Discipline) ? 14 : 4
        reasons.push(`Matches your interest in ${DISCIPLINES[program.discipline as Discipline].toLowerCase()}`)
      }
      // Without a stated interest, general strength is the plainest place to begin.
      if (!aim && !profile.disciplines.length && program.discipline === 'strength') score += 1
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
          cautions.push(
            own.has(NO_EQUIPMENT) && own.size === 1
              ? `Needs ${missing.join(', ')}`
              : `Needs ${missing.join(', ')}. Substitutes are offered when you add it`,
          )
        } else {
          score += 2
          reasons.push(program.equipment.length ? 'You have all the equipment' : 'Needs no equipment')
        }
      }
      return { program, score, reasons, cautions }
    })
    .sort((a, b) => b.score - a.score || spare(a) - spare(b) || a.program.name.localeCompare(b.program.name))
}

/**
 * Puts plans made for about as many days as someone wants to train first, in the order they already had.
 * Short mobility plans only count as training for people who asked for them.
 */
export function forDays(list: Suggestion[], days: number, profile: Profile): Suggestion[] {
  const real = (s: Suggestion) =>
    s.program.discipline !== 'mobility' || profile.main_goal === 'mobility' || profile.disciplines.includes('mobility')
  // Sessions take turns, so a plan for one more day still fits. One for fewer days repeats too soon.
  const far = (s: Suggestion) => {
    const more = s.program.days_per_week - days
    return !real(s) ? 9 : more >= 0 ? Math.min(3, more) : Math.min(3, 0.5 - more)
  }
  return [...list].sort((a, b) => far(a) - far(b))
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
