import { describe, expect, it } from 'vitest'
import {
  displayDistance,
  displayLoad,
  enterDistance,
  enterLoad,
  formatClock,
  formatPace,
  formatTimer,
  parseDuration,
  parseNumber,
} from '../../src/lib/units.ts'
import { displayMeasure, toCanonical } from '../../src/lib/measure.ts'
import { formatSet } from '../../src/lib/training.ts'
import { carry, set } from './build.ts'

describe('loads', () => {
  it('shows pounds without touching the value that was typed', () => {
    const stored = enterLoad(80, 'kg')
    expect(displayLoad(stored, 'lb')).toBeCloseTo(176.4, 1)
    expect(displayLoad(stored, 'kg')).toBe(80)
    expect(stored).toMatchObject({ load_value: 80, load_unit: 'kg', load_kg: 80 })
  })
  it.each([2.5, 45, 102.5, 225, 317.5])('keeps %s lb exact when the setting goes to kg and back', (lb) => {
    const stored = enterLoad(lb, 'lb')
    displayLoad(stored, 'kg')
    expect(displayLoad(stored, 'lb')).toBe(lb)
  })
  it('keeps an empty load empty', () => expect(enterLoad(null, 'kg').load_kg).toBeNull())
})

describe('distance and time', () => {
  it('keeps the entered distance', () => {
    const miles = enterDistance(3.1, 'mi')
    expect(miles.distance_m).toBeCloseTo(4988.97, 1)
    expect(displayDistance(miles, 'mi')).toBe(3.1)
  })
  it.each([
    ['18', 18_000],
    ['18.4', 18_400],
    ['18,4', 18_400],
    ['1:05', 65_000],
    ['1:02:03', 3_723_000],
  ])('reads %s', (text, ms) => {
    expect(parseDuration(text)).toBe(ms)
    expect(parseDuration(formatClock(ms))).toBe(ms)
  })
  it.each(['', 'abc', '1:75', '-4', '1:2:3:4'])('refuses %j', (text) => expect(parseDuration(text)).toBeNull())
  it('reads numbers with either decimal mark', () => {
    expect(parseNumber('62,5')).toBe(62.5)
    expect(parseNumber('62.5')).toBe(62.5)
    expect(parseNumber('6e9')).toBeNull()
    expect(parseNumber('-5')).toBeNull()
  })
  it('formats countdowns and pace', () => {
    expect(formatTimer(90_000)).toBe('1:30')
    expect(formatTimer(-5)).toBe('0:00')
    expect(formatPace(1_500_000, 5000, 'km')).toBe('5:00 /km')
  })
})

it('shows a carry with its load per hand', () => {
  expect(formatSet(set(carry(40, 20, 18_000)), 'carry', { load: 'kg', distance: 'km' })).toBe('40 kg per hand · 20 m · 18 s')
  expect(formatSet(set(carry(180, 20, 18_000, 'total')), 'carry', { load: 'kg', distance: 'km' })).not.toContain('per hand')
})

it('keeps measurements as they were typed', () => {
  const m = { value: toCanonical(181.4, 'lb'), input_value: 181.4, input_unit: 'lb' }
  expect(displayMeasure(m, 'kg')).toBe(82.3)
  expect(displayMeasure(m, 'lb')).toBe(181.4)
})
