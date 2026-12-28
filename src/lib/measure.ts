import { round } from './units.ts'

type Family = 'mass' | 'length' | 'percent' | 'angle' | 'pulse'
export const MEASURES: Record<string, { label: string; family: Family }> = {
  body_weight: { label: 'Body weight', family: 'mass' },
  body_fat: { label: 'Body fat', family: 'percent' },
  waist: { label: 'Waist', family: 'length' },
  chest: { label: 'Chest', family: 'length' },
  shoulders: { label: 'Shoulders', family: 'length' },
  upper_arm: { label: 'Upper arm', family: 'length' },
  thigh: { label: 'Thigh', family: 'length' },
  calf: { label: 'Calf', family: 'length' },
  hips: { label: 'Hips', family: 'length' },
  neck: { label: 'Neck', family: 'length' },
  ankle_flexion: { label: 'Ankle bend', family: 'angle' },
  hip_rotation: { label: 'Hip rotation', family: 'angle' },
  shoulder_flexion: { label: 'Shoulder reach', family: 'angle' },
  resting_pulse: { label: 'Resting pulse', family: 'pulse' },
}
const CANONICAL: Record<Family, string> = { mass: 'kg', length: 'cm', percent: '%', angle: 'deg', pulse: 'bpm' }
export const UNIT_LABEL: Record<string, string> = { '%': '%', deg: '°', bpm: 'bpm', kg: 'kg', lb: 'lb', cm: 'cm', in: 'in' }
const TO: Record<string, number> = { lb: 0.45359237, in: 2.54 }

export const measureLabel = (kind: string) => MEASURES[kind]?.label ?? kind
export const canonicalUnit = (kind: string) => CANONICAL[MEASURES[kind]?.family ?? 'length']
/** Pounds and inches go together, so one setting decides both. */
export const inputUnit = (kind: string, load: 'kg' | 'lb') => {
  const c = canonicalUnit(kind)
  return load === 'lb' ? (c === 'kg' ? 'lb' : c === 'cm' ? 'in' : c) : c
}
export const toCanonical = (v: number, unit: string) => round(v * (TO[unit] ?? 1), 6)
export const fromCanonical = (v: number, unit: string) => v / (TO[unit] ?? 1)

export function displayMeasure(m: { value: number; input_value: number; input_unit: string }, unit: string): number {
  return m.input_unit === unit ? m.input_value : round(fromCanonical(m.value, unit), 1)
}
