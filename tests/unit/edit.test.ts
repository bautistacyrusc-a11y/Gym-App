import { expect, it } from 'vitest'
import { sizeOf, UNTOUCHED } from '../../src/data/edit.ts'

it('works out the size of an edited video', () => {
  expect(sizeOf(1920, 1080, UNTOUCHED, 1280)).toEqual({ width: 1280, height: 720 })
  expect(sizeOf(1920, 1080, { ...UNTOUCHED, turn: 1 }, 1280)).toEqual({ width: 720, height: 1280 })
  expect(sizeOf(1920, 1080, { ...UNTOUCHED, fill: true }, 1280)).toEqual({ width: 608, height: 1080 })
  // Already as tall as a phone, so only the top and bottom go.
  expect(sizeOf(1080, 2400, { ...UNTOUCHED, fill: true }, 1280)).toEqual({ width: 720, height: 1280 })
  // Never made larger, and always even.
  expect(sizeOf(101, 51, UNTOUCHED, 1280)).toEqual({ width: 102, height: 52 })
})
