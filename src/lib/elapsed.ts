import type { Workout } from '../data/types.ts'

type Times = Pick<Workout, 'started_at' | 'finished_at'> & Partial<Pick<Workout, 'paused_at' | 'paused_ms'>>
/** Training time without the pauses. */
export function trainedMs(w: Times, now = Date.now()) {
  const end = Date.parse(w.finished_at ?? w.paused_at ?? '') || now
  return Math.max(0, end - Date.parse(w.started_at) - (w.paused_ms ?? 0))
}
/** What to store when a pause ends. */
export const endPause = (w: Times, now = Date.now()) => ({
  paused_at: null,
  paused_ms: (w.paused_ms ?? 0) + (w.paused_at ? Math.max(0, now - Date.parse(w.paused_at)) : 0),
})
