import { expect, test } from 'vitest'
import { endPause, trainedMs } from '../../src/lib/elapsed.ts'

const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 10, m)).toISOString()
const ms = (m: number) => Date.parse(at(m))
const min = 60_000
test('pauses do not count as training time', () => {
  const w = { started_at: at(0), finished_at: null, paused_at: null, paused_ms: null }
  expect(trainedMs(w, ms(10))).toBe(10 * min)
  const held = { ...w, paused_at: at(10) }
  // The clock stands still, however long the pause is.
  expect(trainedMs(held, ms(50))).toBe(10 * min)
  const back = { ...held, ...endPause(held, ms(30)) }
  expect(back).toMatchObject({ paused_at: null, paused_ms: 20 * min })
  expect(trainedMs(back, ms(35))).toBe(15 * min)
  const again = { ...back, paused_at: at(35) }
  expect(trainedMs({ ...again, ...endPause(again, ms(40)), finished_at: at(40) })).toBe(15 * min)
  // Clocks that disagree never give negative time.
  expect(trainedMs(w, ms(-5))).toBe(0)
  expect(endPause({ ...w, paused_at: at(5) }, ms(0)).paused_ms).toBe(0)
})
