import { expect, it } from 'vitest'
import { estimateBody, navyFat, type BodyInput } from '../../src/lib/body.ts'

const man: BodyInput = { sex: 'male', height: 178, weight: 80, waist: 85, neck: 38, hips: null }
const woman: BodyInput = { sex: 'female', height: 165, weight: 62, waist: 75, neck: 32, hips: 98 }

it('follows the Navy formula for men and women', () => {
  expect(navyFat(man)).toBe(16.4)
  expect(navyFat(woman)).toBe(28.9)
  expect(navyFat({ ...woman, hips: null })).toBeNull()
})
it('gives BMI without the tape and splits the weight with it', () => {
  const bare = estimateBody({ ...man, sex: '', waist: null, neck: null })!
  expect([bare.bmi, bare.bmiLabel, bare.fat, bare.waistToHeight]).toEqual([25.2, 'Overweight', null, null])
  const full = estimateBody(man)!
  expect(full.fatLabel).toBe('Fit')
  expect(full.fatKg + full.leanKg).toBeCloseTo(80, 5)
  expect(full.waistToHeight).toBe(0.48)
})
it('puts the class borders where the World Health Organization does', () => {
  const at = (bmi: number) => estimateBody({ ...man, height: 200, weight: bmi * 4 })!.bmiLabel
  expect([18.4, 18.5, 24.9, 25, 29.9, 30].map(at)).toEqual([
    'Underweight',
    'Healthy weight',
    'Healthy weight',
    'Overweight',
    'Overweight',
    'Obesity',
  ])
})
it('refuses measurements that cannot belong together', () => {
  expect(navyFat({ ...man, waist: 38 })).toBeNull()
  expect(navyFat({ ...man, waist: 50 })).toBeNull()
  expect(estimateBody({ ...man, height: 17 })).toBeNull()
})
