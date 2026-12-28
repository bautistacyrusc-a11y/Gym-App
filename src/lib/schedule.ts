import { v5 as uuidv5 } from 'uuid'
import { addDays, daysBetween, weekday } from './dates.ts'

export interface PlannedSession {
  id: string
  routineIndex: number
  date: string
  isDeload: boolean
}

/** Ids come from the program and date, so two devices that extend a schedule offline create the same rows. */
export const sessionId = (programId: string, date: string) => uuidv5(date, programId)

/** Cycles through a program's sessions on the chosen weekdays. */
export function planSessions(o: {
  programId: string
  routineCount: number
  weekdays: number[]
  from: string
  through: string
  /** How many sessions have been planned before "from". */
  startIndex: number
  /** The day the program began, for deload weeks. */
  startedOn: string
  deloadEveryWeeks: number | null
}): PlannedSession[] {
  const out: PlannedSession[] = []
  if (!o.routineCount || !o.weekdays.length) return out
  let i = o.startIndex
  for (let d = o.from; d <= o.through; d = addDays(d, 1)) {
    if (!o.weekdays.includes(weekday(d))) continue
    const week = Math.floor(daysBetween(o.startedOn, d) / 7) + 1
    out.push({
      id: sessionId(o.programId, d),
      routineIndex: i % o.routineCount,
      date: d,
      isDeload: o.deloadEveryWeeks !== null && week % o.deloadEveryWeeks === 0,
    })
    i++
  }
  return out
}

/** Spreads training days across the week, for example Monday, Wednesday and Friday for three. */
export function suggestWeekdays(days: number): number[] {
  const table: Record<number, number[]> = {
    1: [1],
    2: [1, 4],
    3: [1, 3, 5],
    4: [1, 2, 4, 5],
    5: [1, 2, 3, 5, 6],
    6: [1, 2, 3, 4, 5, 6],
    7: [0, 1, 2, 3, 4, 5, 6],
  }
  return table[days] ?? table[3]!
}
