import { turnOf, type Head, type Photo } from './face.ts'

export type Want = 'front' | 'side' | 'other'
export interface Look {
  /** What to change, or null when the picture can be used. */
  hint: string | null
  /** Degrees to one side, to ask for the opposite one next. */
  side: number
}
const CHEEKS = [50, 280, 205, 425, 101, 330]

/** Says whether a picture is good enough, and otherwise the one thing to change first. */
export function judge(head: Head, faces: Photo['marks'][], photo: Omit<Photo, 'marks'>, want: Want, before = 0, live = true): Look {
  const marks = faces[0]
  const no = (hint: string, side = 0): Look => ({ hint, side })
  if (!marks) return no(live ? 'Put your face in the oval' : 'No face was found. Use a clear picture from the front.')
  if (faces.length > 1) return no('Only you should be in the picture')
  const [xs, ys] = [marks.map((m) => m.x), marks.map((m) => m.y)]
  const [left, right, top, low] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const tall = low - top
  if (left < 0 || right > 1 || top < 0 || low > 1) return no('Your whole face has to be in the picture')
  if (tall * photo.height < 220) return no(live ? 'Come closer' : 'Your face is too small in this picture')
  if (live && tall < 0.36) return no('Come closer')
  if (live && tall > 0.78) return no('Move back a little')
  if (live && (Math.abs((left + right) / 2 - 0.5) > 0.17 || Math.abs((top + low) / 2 - 0.5) > 0.19))
    return no('Put your face in the middle')
  let light = 0
  for (const i of CHEEKS) {
    const at = 4 * (Math.floor(marks[i]!.y * photo.height) * photo.width + Math.floor(marks[i]!.x * photo.width))
    light += (0.3 * photo.pixels[at]! + 0.59 * photo.pixels[at + 1]! + 0.11 * photo.pixels[at + 2]!) / CHEEKS.length
  }
  if (light < 32) return no('Too dark. Face a window or a lamp')
  if (light > 246) return no('Too bright. Turn away from the light')
  const { side, up, tilt } = turnOf(head, { ...photo, marks })
  if (Math.abs(tilt) > 14) return no('Hold your head upright', side)
  if (Math.abs(up - 4.5) > 16) return no(up > 4.5 ? 'Lower your chin a little' : 'Lift your chin a little', side)
  if (want === 'front' && Math.abs(side) > (live ? 9 : 20)) return no('Look straight ahead', side)
  if (want !== 'front') {
    if (Math.abs(side) < 20 || (want === 'other' && side * before > 0))
      return no(want === 'other' ? 'Now slowly turn to the other side' : 'Slowly turn your head to one side', side)
    if (Math.abs(side) > 42) return no('Turn back a little', side)
  }
  const gap = Math.hypot((marks[13]!.x - marks[14]!.x) * photo.width, (marks[13]!.y - marks[14]!.y) * photo.height)
  if (gap > 0.045 * tall * photo.height) return no('Close your mouth', side)
  return { hint: null, side }
}

/** How far the face moved between two looks, as part of its height. */
export function moved(a: Photo['marks'], b: Photo['marks']) {
  const ys = b.map((m) => m.y)
  let sum = 0
  for (const i of [1, 33, 263, 61, 291, 152]) sum += Math.hypot(a[i]!.x - b[i]!.x, a[i]!.y - b[i]!.y) / 6
  return sum / (Math.max(...ys) - Math.min(...ys))
}
