import { round } from './units.ts'

export type Sex = 'male' | 'female'
/** Centimetres and kilograms. Hips are only needed for women. */
export interface BodyInput {
  sex: Sex | ''
  height: number | null
  weight: number | null
  waist: number | null
  neck: number | null
  hips: number | null
}
export interface BodyResult {
  bmi: number
  bmiLabel: string
  /** Percent of the weight, or null when a measurement is missing or they cannot belong together. */
  fat: number | null
  fatLabel: string
  fatKg: number
  leanKg: number
  waistToHeight: number | null
}
/** World Health Organization classes for adults. */
export const BMI_CLASSES: [below: number, label: string][] = [
  [18.5, 'Underweight'],
  [25, 'Healthy weight'],
  [30, 'Overweight'],
  [Infinity, 'Obesity'],
]
/** American Council on Exercise ranges. */
const FAT_CLASSES: Record<Sex, [below: number, label: string][]> = {
  male: [
    [2, 'Below essential fat'],
    [6, 'Essential fat'],
    [14, 'Athletic'],
    [18, 'Fit'],
    [25, 'Average'],
    [Infinity, 'High'],
  ],
  female: [
    [10, 'Below essential fat'],
    [14, 'Essential fat'],
    [21, 'Athletic'],
    [25, 'Fit'],
    [32, 'Average'],
    [Infinity, 'High'],
  ],
}
const label = (classes: [number, string][], v: number) => classes.find(([below]) => v < below)![1]

/** United States Navy circumference method, Hodgdon and Beckett 1984, metric form. */
export function navyFat({ sex, height, waist, neck, hips }: BodyInput): number | null {
  if (!sex || !height || !waist || !neck || (sex === 'female' && !hips)) return null
  const girth = sex === 'male' ? waist - neck : waist + hips! - neck
  if (girth <= 0) return null
  const density =
    sex === 'male'
      ? 1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(height)
      : 1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(height)
  const fat = 495 / density - 450
  // Outside this range the tape was misread. A number would only mislead.
  return Number.isFinite(fat) && fat >= 2 && fat <= 65 ? round(fat, 1) : null
}

export function estimateBody(input: BodyInput): BodyResult | null {
  const { sex, height, weight, waist } = input
  if (!height || !weight || height < 100 || height > 250 || weight < 20 || weight > 500) return null
  const bmi = round(weight / (height / 100) ** 2, 1)
  const fat = navyFat(input)
  const fatKg = fat === null ? 0 : round((weight * fat) / 100, 2)
  return {
    bmi,
    bmiLabel: label(BMI_CLASSES, bmi),
    fat,
    fatLabel: fat === null || !sex ? '' : label(FAT_CLASSES[sex], fat),
    fatKg,
    leanKg: round(weight - fatKg, 2),
    waistToHeight: waist ? round(waist / height, 2) : null,
  }
}
