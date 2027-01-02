import { describe, expect, it } from 'vitest'
import { align, blendFace, headOf, makeFace, SIDE, turnOf, unroll, type Head, type Photo } from '../../src/coach/face.ts'
import { judge } from '../../src/coach/scan.ts'
import { fitBuild, fitWeight, headOfBody, mixOf, reliefOf, shapesOf, sizeOf } from '../../src/coach/shape.ts'

describe('the own body', () => {
  it.each([
    ['man', 170, 50, null],
    ['man', 175, 72, 80],
    ['man', 175, 110, 112],
    ['man', 190, 95, 92],
    ['woman', 158, 46, 62],
    ['woman', 165, 62, null],
    ['woman', 165, 95, 104],
  ] as const)('of a %s of %i cm and %i kg weighs that much', async (who, height, kg, waist) => {
    const { table } = await shapesOf(who)
    const size = sizeOf(table, fitBuild(table, { who, height, kg, waist }), height)
    expect(Math.abs(size.kg / kg - 1)).toBeLessThan(0.03)
    if (waist) expect(Math.abs(size.waist / waist - 1)).toBeLessThan(0.12)
  })

  it('tells muscle from fat by the waist or the body fat', async () => {
    const { table } = await shapesOf('man')
    const at = (more: object) => fitBuild(table, { who: 'man', height: 178, kg: 88, ...more })
    expect(at({ waist: 82 }).muscle).toBeGreaterThan(at({ waist: 104 }).muscle + 0.2)
    expect(at({ fat: 12 }).muscle).toBeGreaterThan(at({ fat: 32 }).muscle + 0.2)
  })

  it('keeps the muscle at another weight', async () => {
    const { table } = await shapesOf('man')
    const now = fitBuild(table, { who: 'man', height: 175, kg: 90, waist: 98 })
    const goal = fitWeight(table, now, 175, 75)
    expect(goal.muscle).toBe(now.muscle)
    expect(goal.weight).toBeLessThan(now.weight)
    expect(sizeOf(table, goal, 175).kg).toBeCloseTo(75, 0)
  })

  it('shows muscles less clearly under more fat', async () => {
    const build = { muscle: 0.6, weight: 0.5 }
    expect(reliefOf('man', build, 175, 72)).toBeGreaterThan(reliefOf('man', build, 175, 95))
    expect(reliefOf('man', build, 175, 120)).toBe(0)
  })

  it('has a larger head for the body of a shorter or heavier person', () => {
    const at = (height: number, weight = 0.5) => headOfBody('man', { muscle: 0.4, weight }, height)
    expect(at(182)).toBe(1)
    expect(at(165)).toBeGreaterThan(at(175))
    expect(at(175, 1)).toBeGreaterThan(at(175))
    expect(at(140, 1.5)).toBeLessThan(1.25)
  })

  it('mixes shapes that add up to one body', () => {
    for (const muscle of [0, 0.3, 1])
      for (const weight of [0, 0.4, 0.5, 1, 1.4]) expect(mixOf({ muscle, weight }).reduce((a, b) => a + b)).toBeCloseTo(1)
  })
})

const W = 600
const H = 800
/** A picture of the model's own head, turned by some degrees, in one colour. */
function picture(head: Head, degrees: number, color = [180, 140, 110], scale = 2200): Photo {
  const a = (degrees * Math.PI) / 180
  const pixels = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < pixels.length; i += 4) pixels.set([...color, 255], i)
  const mid = [0, 1, 2].map((k) => {
    let [low, high] = [Infinity, -Infinity]
    for (let i = k; i < head.points.length; i += 3) [low, high] = [Math.min(low, head.points[i]!), Math.max(high, head.points[i]!)]
    return (low + high) / 2
  })
  const marks = Array.from({ length: 478 }, (_, i) => {
    const [x, y, z] = [0, 1, 2].map((k) => head.points[3 * i + k]! - mid[k]!) as [number, number, number]
    const [tx, tz] = [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]
    return { x: 0.5 + (tx * scale) / W, y: 0.5 - (y * scale) / H, z: (-tz * scale) / W }
  })
  return { width: W, height: H, pixels, marks }
}

describe('the face scan', () => {
  it.each(['man', 'woman'] as const)('has the lips of the %s on the outside of the head', async (who) => {
    const head = await headOf(who)
    for (const m of [13, 14, 78, 87, 178, 308, 317, 402, 407, 415]) expect(head.points[3 * m + 2]).toBeGreaterThan(0.13)
  })

  it('gives the face one colour under uneven light and keeps its features', async () => {
    const head = await headOf('man')
    const photo = picture(head, 0, [170, 125, 95])
    const around = photo.marks[52]!
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = 4 * (y * W + x)
        // The light comes from one side, and a brow is dark.
        for (let c = 0; c < 3; c++) photo.pixels[i + c] = photo.pixels[i + c]! * (0.55 + (0.45 * x) / W)
        if (Math.hypot(x - around.x * W, (y - around.y * H) * 3) < 24) photo.pixels.set([30, 22, 18], i)
      }
    const face = makeFace('man', head, [photo])
    const { pixels, tone } = blendFace(head, face)
    const flat = unroll(head)
    const at = (from: Uint8ClampedArray, m: number) => {
      const [x, y] = flat(head.points[3 * m]!, head.points[3 * m + 1]!, head.points[3 * m + 2]!).map(Math.round) as [number, number]
      return from[4 * (y * SIDE + x)]!
    }
    // Near both ears the face is as bright as the rest of the body.
    const body = 255 * (1.055 * tone[0] ** (1 / 2.4) - 0.055)
    for (const m of [123, 352]) expect(Math.abs(at(pixels, m) - body)).toBeLessThan(14)
    expect(at(pixels, 52)).toBeLessThan(body * 0.5)
  })

  it('finds how far a head is turned', async () => {
    const head = await headOf('man')
    for (const d of [-30, 0, 25]) expect(turnOf(head, picture(head, d)).side).toBeCloseTo(d, 0)
  })

  it('leaves the head as it is when the face is the same', async () => {
    const head = await headOf('woman')
    const face = makeFace('woman', head, [picture(head, 0), picture(head, 28), picture(head, -28)])
    expect(Math.max(...face.moves.map(Math.abs)) / 1e4).toBeLessThan(0.004)
    expect(face.pixels.length).toBe(SIDE * SIDE * 4)
    const [x, y] = unroll(head)(head.points[3 * 50]!, head.points[3 * 50 + 1]!, head.points[3 * 50 + 2]!)
    const at = 4 * (Math.round(y) * SIDE + Math.round(x))
    expect(Math.abs(face.pixels[at]! - 180)).toBeLessThan(14)
  })

  it('moves one cloud of points onto another', () => {
    const from = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 2, 0],
      [0, 0, 3],
    ]
    const { turn } = align(
      from,
      from.map(([x, y, z]) => [-y! * 2 + 5, x! * 2, z! * 2]),
    )
    expect(turn[0]).toBeCloseTo(0)
    expect(Math.abs(turn[1]!)).toBeCloseTo(1)
  })

  it('asks for one thing at a time', async () => {
    const head = await headOf('man')
    const ask = (p: Photo, want: 'front' | 'side' | 'other' = 'front', before = 0, n = 1) =>
      judge(
        head,
        Array.from({ length: n }, () => p.marks),
        p,
        want,
        before,
      ).hint
    const front = picture(head, 0)
    expect(judge(head, [], front, 'front').hint).toBe('Put your face in the oval')
    expect(ask(front, 'front', 0, 2)).toBe('Only you should be in the picture')
    expect(ask(front)).toBeNull()
    expect(ask(picture(head, 20))).toBe('Look straight ahead')
    expect(ask(picture(head, 0, [10, 10, 10]))).toMatch(/dark/)
    expect(ask(picture(head, 0, [255, 255, 255]))).toMatch(/bright/)
    expect(ask(picture(head, 0, undefined, 900))).toBe('Come closer')
    expect(ask(front, 'side')).toMatch(/to one side/)
    expect(ask(picture(head, 30), 'side')).toBeNull()
    expect(ask(picture(head, 30), 'other', 28)).toMatch(/other side/)
    expect(ask(picture(head, -30), 'other', 28)).toBeNull()
  })
})
