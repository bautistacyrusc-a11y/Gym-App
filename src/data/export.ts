import type { LocalDb } from './db.ts'
import { loadLog } from './queries.ts'
import { alive } from './repo.ts'
import { SYNC_TABLES } from './types.ts'

/** Quotes separators and defuses cells that a spreadsheet would run as a formula. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

const COLUMNS = [
  'date',
  'workout',
  'started_at',
  'finished_at',
  'paused_seconds',
  'exercise',
  'discipline',
  'tracking',
  'implement',
  'set',
  'kind',
  'status',
  'result',
  'load',
  'load_unit',
  'load_basis',
  'load_kg',
  'reps',
  'distance',
  'distance_unit',
  'distance_m',
  'duration_seconds',
  'rounds',
  'work_seconds',
  'interval_rest_seconds',
  'height_cm',
  'side',
  'implement_count',
  'sequence',
  'splits_ms',
  'drops',
  'rpe',
  'rir',
  'tempo',
  'set_note',
  'exercise_note',
] as const

export async function exportCsv(db: LocalDb): Promise<string> {
  const lines = [COLUMNS.join(',')]
  for (const { workout: w, exercise: e, sets } of await loadLog(db))
    for (const [i, s] of sets.entries()) {
      const row: Record<(typeof COLUMNS)[number], unknown> = {
        date: w.local_date,
        workout: w.name,
        started_at: w.started_at,
        finished_at: w.finished_at,
        paused_seconds: Math.round((w.paused_ms ?? 0) / 1000),
        exercise: e.exercise_name,
        discipline: e.discipline,
        tracking: e.tracking,
        implement: e.implement,
        set: i + 1,
        kind: s.kind,
        status: s.status,
        result: s.success === null ? '' : s.success ? 'made' : 'missed',
        load: s.load_value,
        load_unit: s.load_value === null ? '' : s.load_unit,
        load_basis: s.load_basis,
        load_kg: s.load_kg,
        reps: s.reps,
        distance: s.distance_value,
        distance_unit: s.distance_value === null ? '' : s.distance_unit,
        distance_m: s.distance_m,
        duration_seconds: s.duration_ms === null ? null : s.duration_ms / 1000,
        rounds: s.rounds,
        work_seconds: s.work_seconds,
        interval_rest_seconds: s.interval_rest_seconds,
        height_cm: s.height_cm,
        side: s.side,
        implement_count: s.implement_count,
        sequence: s.sequence,
        splits_ms: (s.splits_ms as unknown[]).length ? s.splits_ms : '',
        drops: s.drops,
        rpe: s.rpe,
        rir: s.rir,
        tempo: s.tempo,
        set_note: s.note,
        exercise_note: e.notes,
      }
      lines.push(COLUMNS.map((c) => csvCell(row[c])).join(','))
    }
  return lines.join('\r\n') + '\r\n'
}

/** Everything the account owns, including changes that have not synced yet. Shared catalog rows are left out. */
export async function exportJson(db: LocalDb): Promise<string> {
  const out: Record<string, unknown> = { format: 'gym-log-export', format_version: 1, exported_at: new Date().toISOString() }
  for (const t of SYNC_TABLES) {
    const rows = (await db.table(t).toArray()) as { user_id: string | null; deleted_at: string | null }[]
    out[t] = alive(rows)
      .filter((r) => r.user_id === db.userId)
      .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_') && k !== 'last_mutation')))
  }
  return JSON.stringify(out, null, 2)
}

const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replaceAll('\n', '\\n')
/** Calendar file with an alarm per session. Works even when the app is closed. */
export function exportIcs(sessions: { id: string; date: string; name: string }[], time: string): string {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')
  const at = time.slice(0, 5).replace(':', '')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vigro//EN',
    ...sessions.flatMap((s) => [
      'BEGIN:VEVENT',
      `UID:${s.id}@gym-log`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${s.date.replaceAll('-', '')}T${at}00`,
      'DURATION:PT1H',
      `SUMMARY:${icsText(s.name)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsText(s.name)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}

export function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
