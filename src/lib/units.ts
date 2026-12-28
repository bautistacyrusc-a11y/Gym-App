export type LoadUnit = 'kg' | 'lb'
export type DistanceUnit = 'm' | 'km' | 'mi' | 'yd' | 'ft'

export const KG_PER_LB = 0.45359237
const METRES: Record<DistanceUnit, number> = { m: 1, km: 1000, mi: 1609.344, yd: 0.9144, ft: 0.3048 }

export const round = (n: number, places: number) => {
  const f = 10 ** places
  return Math.round((n + Number.EPSILON) * f) / f
}

export const toKg = (value: number, unit: LoadUnit) => (unit === 'lb' ? round(value * KG_PER_LB, 6) : value)
export const fromKg = (kg: number, unit: LoadUnit) => (unit === 'lb' ? kg / KG_PER_LB : kg)
export const toMetres = (value: number, unit: DistanceUnit) => round(value * METRES[unit], 4)
export const fromMetres = (m: number, unit: DistanceUnit) => m / METRES[unit]

export interface StoredLoad {
  load_value: number | null
  load_unit: string
  load_kg: number | null
}

/** Shows the number exactly as typed when the units match, so switching units back never drifts. */
export function displayLoad(row: StoredLoad, unit: LoadUnit): number | null {
  if (row.load_value === null || row.load_kg === null) return null
  return row.load_unit === unit ? row.load_value : round(fromKg(row.load_kg, unit), 1)
}

export const enterLoad = (value: number | null, unit: LoadUnit): StoredLoad => ({
  load_value: value,
  load_unit: unit,
  load_kg: value === null ? null : toKg(value, unit),
})

export interface StoredDistance {
  distance_value: number | null
  distance_unit: string
  distance_m: number | null
}
export function displayDistance(row: StoredDistance, unit: DistanceUnit): number | null {
  if (row.distance_value === null || row.distance_m === null) return null
  return row.distance_unit === unit ? row.distance_value : round(fromMetres(row.distance_m, unit), 2)
}
export const enterDistance = (value: number | null, unit: DistanceUnit): StoredDistance => ({
  distance_value: value,
  distance_unit: unit,
  distance_m: value === null ? null : toMetres(value, unit),
})

/** Accepts "18", "18.4", "1:05" and "1:02:03". Returns milliseconds, or null when unreadable. */
export function parseDuration(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) return null
  const parts = t.split(':').map(Number)
  if (parts.slice(1).some((p) => p >= 60)) return null
  return Math.round(parts.reduce((sum, p) => sum * 60 + p, 0) * 1000)
}

/** Clock style without a unit: 18, 18.4, 1:05, 1:02:03. */
export function formatClock(ms: number): string {
  const tenths = Math.round(ms / 100)
  const s = tenths / 10
  if (s < 60) return Number.isInteger(s) ? String(s) : s.toFixed(1)
  const whole = Math.floor(s)
  const frac = tenths % 10 ? `.${tenths % 10}` : ''
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const sec = String(whole % 60).padStart(2, '0')
  return (h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`) + frac
}
export const formatDuration = (ms: number) => (ms < 59_950 ? `${formatClock(ms)} s` : formatClock(ms))

/** Countdown style, always m:ss. */
export function formatTimer(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')
  return `${h ? `${h}:` : ''}${mm}:${String(s % 60).padStart(2, '0')}`
}

export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export const formatNumber = (n: number, places = 2) => String(round(n, places))

export function formatPace(ms: number, metres: number, unit: 'km' | 'mi'): string {
  return `${formatTimer(ms / fromMetres(metres, unit))} /${unit}`
}
