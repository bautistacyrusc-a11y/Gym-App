/** Takes hidden details, above all the place where something was filmed, out of pictures and videos. */

export type MediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4' | 'video/webm'

/** What a file really is, told by its first bytes and not by its name. */
export function mediaType(b: Uint8Array): MediaType | null {
  const is = (at: number, ...v: number[]) => v.every((x, i) => b[at + i] === x)
  const word = (at: number) => String.fromCharCode(...b.subarray(at, at + 4))
  if (is(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (is(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (word(0) === 'RIFF' && word(8) === 'WEBP') return 'image/webp'
  if (word(4) === 'ftyp' && !/^(hei|mif|avif|avis|msf)/.test(word(8))) return 'video/mp4'
  if (is(0, 0x1a, 0x45, 0xdf, 0xa3)) return 'video/webm'
  return null
}

const INSIDE = new Set(['moov', 'trak', 'mdia', 'minf', 'moof', 'traf'])
const PRIVATE = new Set(['udta', 'meta', 'uuid'])
/** Blanks the boxes of a video that can hold a place, a phone name or a date. Sizes stay the same, so it still plays. */
function cleanVideo(b: Uint8Array, from = 0, to = b.length) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let at = from
  while (at + 8 <= to) {
    let size = view.getUint32(at)
    let head = 8
    if (size === 1 && at + 16 <= to) {
      size = Number(view.getBigUint64(at + 8))
      head = 16
    } else if (size === 0) size = to - at
    if (size < head || at + size > to) return
    const kind = String.fromCharCode(...b.subarray(at + 4, at + 8))
    if (PRIVATE.has(kind)) {
      b.set([0x66, 0x72, 0x65, 0x65], at + 4) // "free": players skip it
      b.fill(0, at + head, at + size)
    } else if (INSIDE.has(kind)) cleanVideo(b, at + head, at + size)
    at += size
  }
}
/** Leaves out the parts of a photo file that hold notes from the camera. */
function cleanJpeg(b: Uint8Array): Uint8Array {
  const keep: Uint8Array[] = [b.subarray(0, 2)]
  let at = 2
  while (at + 4 <= b.length && b[at] === 0xff) {
    const mark = b[at + 1]!
    if (mark === 0xda) break
    const end = at + 2 + ((b[at + 2]! << 8) | b[at + 3]!)
    // APP1 is Exif and XMP, APP13 is IPTC, FE is a comment.
    if (mark !== 0xe1 && mark !== 0xed && mark !== 0xfe) keep.push(b.subarray(at, end))
    at = end
  }
  keep.push(b.subarray(Math.min(at, b.length)))
  const out = new Uint8Array(keep.reduce((n, k) => n + k.length, 0))
  let to = 0
  for (const k of keep) {
    out.set(k, to)
    to += k.length
  }
  return out
}
function dropChunks(b: Uint8Array, start: number, step: (at: number) => [string, number], names: string[]): Uint8Array {
  const out = new Uint8Array(b.length)
  out.set(b.subarray(0, start))
  let [at, to] = [start, start]
  while (at + 8 <= b.length) {
    const [name, size] = step(at)
    const end = Math.min(b.length, at + size)
    if (!names.includes(name)) {
      out.set(b.subarray(at, end), to)
      to += end - at
    }
    at = end
  }
  return out.slice(0, to)
}
export function clean(b: Uint8Array, type: MediaType): Uint8Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const word = (at: number) => String.fromCharCode(...b.subarray(at, at + 4))
  if (type === 'video/mp4') cleanVideo(b)
  if (type === 'image/jpeg') return cleanJpeg(b)
  if (type === 'image/png') return dropChunks(b, 8, (at) => [word(at + 4), view.getUint32(at) + 12], ['eXIf', 'tEXt', 'iTXt', 'zTXt'])
  if (type === 'image/webp') {
    const out = dropChunks(
      b,
      12,
      (at) => {
        const size = view.getUint32(at + 4, true)
        return [word(at), 8 + size + (size % 2)]
      },
      ['EXIF', 'XMP '],
    )
    const v = new DataView(out.buffer)
    v.setUint32(4, out.length - 8, true)
    // The header says which extra parts follow.
    if (String.fromCharCode(...out.subarray(12, 16)) === 'VP8X') out[20]! &= ~0x0c
    return out
  }
  return b
}
