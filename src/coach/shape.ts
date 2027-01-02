import type { Who } from './figure.ts'

/** Steps of the table in the shape files. Muscle and weight run from 0 to 1, and heavier bodies go on beyond. */
export const MUSCLE = [0, 0.25, 0.5, 0.75, 1]
export const FAT = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5]

export interface Shapes {
  file: string
  /** Metres for one step of the stored numbers. */
  step: number
  counts: Record<string, number>
  bones: Record<string, number[][]>
  /** Volume, waist and hips for a height of one, by muscle and weight. */
  table: number[][][]
}
export interface Build {
  /** From little to much muscle. */
  muscle: number
  /** From thin to heavy. */
  weight: number
}
export interface Numbers {
  who: Who
  height: number
  kg: number
  waist?: number | null
  fat?: number | null
}
const DENSITY = 1010
/** Lean mass divided by the height squared, for little, usual and much muscle. */
const LEAN: Record<Who, [number, number]> = { man: [16.5, 25], woman: [13, 20] }
const USUAL: Record<Who, number> = { man: 0.35, woman: 0.2 }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** What a body of this shape weighs and measures at a height in centimetres. */
export function sizeOf(table: Shapes['table'], { muscle, weight }: Build, height: number) {
  const spot = (steps: number[], v: number): [number, number] => {
    const i = clamp(steps.findIndex((s) => s > v) - 1, 0, steps.length - 2)
    const at = v >= steps.at(-1)! ? steps.length - 2 : i
    return [at, (v - steps[at]!) / (steps[at + 1]! - steps[at]!)]
  }
  const [[i, s], [j, t]] = [spot(MUSCLE, muscle), spot(FAT, weight)]
  const of = (k: number) => {
    const row = (a: number) => table[a]![j]![k]! * (1 - t) + table[a]![j + 1]![k]! * t
    return row(i) * (1 - s) + row(i + 1) * s
  }
  return { kg: of(0) * (height / 100) ** 3 * DENSITY, waist: of(1) * height, hips: of(2) * height }
}

/**
 * The shape that comes closest to what somebody weighs and measures. The weight counts most. The waist, or the body fat,
 * tells muscle from fat. With neither of them a usual amount of muscle is assumed.
 */
export function fitBuild(table: Shapes['table'], { who, height, kg, waist, fat }: Numbers): Build {
  const [low, high] = LEAN[who]
  const lean = fat ? clamp((((1 - fat / 100) * kg) / (height / 100) ** 2 - low) / (high - low), 0, 1) : null
  const usual = USUAL[who]
  let best: Build = { muscle: usual, weight: 0.5 }
  let least = Infinity
  for (let muscle = 0; muscle <= 1.0001; muscle += 0.02)
    for (let weight = 0; weight <= 1.5001; weight += 0.02) {
      const s = sizeOf(table, { muscle, weight }, height)
      const off =
        (60 * (s.kg / kg - 1)) ** 2 +
        (waist ? (22 * (s.waist / waist - 1)) ** 2 : 0) +
        (lean === null ? (waist ? 0.1 : 1) * (muscle - usual) ** 2 : 2 * (muscle - lean) ** 2)
      if (off < least) [least, best] = [off, { muscle, weight }]
    }
  return { muscle: Number(best.muscle.toFixed(2)), weight: Number(best.weight.toFixed(2)) }
}
/** The same person at another weight. The muscle stays, because nobody can know how it will change. */
export const fitWeight = (table: Shapes['table'], now: Build, height: number, kg: number): Build => {
  let best = now.weight
  let least = Infinity
  for (let weight = 0; weight <= 1.5001; weight += 0.01) {
    const off = Math.abs(sizeOf(table, { ...now, weight }, height).kg - kg)
    if (off < least) [least, best] = [off, weight]
  }
  return { muscle: now.muscle, weight: Number(best.toFixed(2)) }
}

/** How clearly muscles show under the skin, from 0 to 1. Lines fade as the fat above them grows. */
export function reliefOf(who: Who, { muscle }: Build, height: number, kg: number) {
  const [low, high] = LEAN[who]
  const fat = 1 - ((low + (high - low) * muscle) * (height / 100) ** 2) / kg
  const [clear, gone] = who === 'man' ? [0.1, 0.26] : [0.18, 0.34]
  return clamp(1 - (fat - clear) / (gone - clear), 0, 1) * (0.35 + 0.65 * muscle)
}

/** How tall the two drawn people are, in centimetres. */
const DRAWN: Record<Who, number> = { man: 182, woman: 169 }
/**
 * How much larger the head is than on the drawn person. Heads differ far less than heights do, so a shorter person has a
 * larger head for the body, and the fat of a heavier person is on the head as well.
 */
export const headOfBody = (who: Who, { weight }: Build, height: number) =>
  Number((clamp((DRAWN[who] / height) ** 0.85, 0.94, 1.14) * (1 + 0.08 * Math.max(0, weight - 0.5))).toFixed(3))

/** How much of each of the six stored shapes goes into a mix. */
export function mixOf({ muscle: m, weight: w }: Build): number[] {
  const at = Math.min(1, Math.floor(w * 2))
  const t = w * 2 - at
  const out = [0, 0, 0, 0, 0, 0]
  for (const [row, x] of [
    [0, 1 - m],
    [1, m],
  ] as const) {
    out[3 * row + at]! += x * (1 - t)
    out[3 * row + at + 1]! += x * t
  }
  return out
}

export const shapesOf = async (who: Who): Promise<Shapes> =>
  who === 'man' ? (await import('./shapes-man.json')).default : (await import('./shapes-woman.json')).default
