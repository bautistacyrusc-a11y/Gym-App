/** Edits of a photo or video before it is posted. The preview and the finished file are drawn by the same code. */
import { clean, mediaType } from '../lib/media.ts'

export const MAX_FILE = 24 * 1024 * 1024
/** Seconds. */
export const MAX_FILM = 90

export interface Edit {
  /** Seconds, only for videos. An end of 0 means that the length is not known yet. */
  start: number
  end: number
  /** Crops to the shape of a phone. */
  fill: boolean
  /** Quarter turns to the right. */
  turn: number
  quiet: boolean
  text: string
  at: 'top' | 'middle' | 'bottom'
}
export const UNTOUCHED: Edit = { start: 0, end: 0, fill: false, turn: 0, quiet: false, text: '', at: 'middle' }

/** Size of the finished picture. Video needs even numbers. */
export function sizeOf(w: number, h: number, edit: Edit, most: number) {
  let [a, b] = edit.turn % 2 ? [h, w] : [w, h]
  if (edit.fill) {
    b = Math.min(b, (a * 16) / 9)
    a = (b * 9) / 16
  }
  const k = Math.min(1, most / Math.max(a, b))
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2)
  return { width: even(a), height: even(b) }
}

type Ctx = CanvasRenderingContext2D
function words(c: Ctx, text: string, most: number) {
  const lines: string[] = []
  for (const part of text.split('\n')) {
    let line = ''
    for (const word of part.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (line && c.measureText(next).width > most) {
        lines.push(line)
        line = word
      } else line = next
    }
    lines.push(line)
  }
  return lines
}
/** Draws one picture with its edits. w and h are the size of the source as it is seen, before any turn. */
export function paint(c: Ctx, draw: (x: number, y: number, w: number, h: number) => void, w: number, h: number, edit: Edit) {
  const { width, height } = c.canvas
  const [a, b] = edit.turn % 2 ? [h, w] : [w, h]
  const k = Math.max(width / a, height / b)
  c.save()
  c.fillStyle = '#000'
  c.fillRect(0, 0, width, height)
  c.translate(width / 2, height / 2)
  c.rotate((edit.turn * Math.PI) / 2)
  draw((-w * k) / 2, (-h * k) / 2, w * k, h * k)
  c.restore()
  if (!edit.text.trim()) return
  const size = Math.round(Math.min(width, height) * 0.085)
  c.save()
  c.font = `700 ${size}px 'Figtree Variable', system-ui, sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  c.lineWidth = size / 5
  c.strokeStyle = 'rgb(0 0 0 / 0.75)'
  c.fillStyle = '#fff'
  const lines = words(c, edit.text.trim(), width * 0.86)
  const step = size * 1.2
  const middle = {
    top: height * 0.12 + ((lines.length - 1) * step) / 2,
    middle: height / 2,
    bottom: height * 0.72 - ((lines.length - 1) * step) / 2,
  }
  lines.forEach((line, i) => {
    const y = middle[edit.at] + (i - (lines.length - 1) / 2) * step
    c.strokeText(line, width / 2, y, width * 0.94)
    c.fillText(line, width / 2, y, width * 0.94)
  })
  c.restore()
}

const WRONG = 'That kind of file cannot be posted. Use a photo or a video.'
async function photo(file: File, edit: Edit): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error(WRONG)
  })
  const canvas = Object.assign(document.createElement('canvas'), sizeOf(picture.width, picture.height, edit, 1440))
  const c = canvas.getContext('2d')!
  paint(c, (x, y, w, h) => c.drawImage(picture, x, y, w, h), picture.width, picture.height, edit)
  picture.close()
  // Drawing it again also leaves out the place where it was taken.
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error(WRONG))), 'image/jpeg', 0.84))
}

async function film(file: File, edit: Edit, progress: (share: number) => void): Promise<Blob> {
  const m = await import('mediabunny')
  const input = new m.Input({ source: new m.BlobSource(file), formats: m.ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error(WRONG)
  const [w, h] = [await track.getDisplayWidth(), await track.getDisplayHeight()]
  const length = await input.computeDuration()
  const end = Math.min(edit.end || MAX_FILM, length, edit.start + MAX_FILM)
  const size = sizeOf(w, h, edit, 1280)
  // MP4 plays on every phone. The other kind is for browsers that cannot make it.
  const mp4 = await m.canEncodeVideo('avc', size)
  const codec = mp4 ? 'avc' : ((await m.getFirstEncodableVideoCodec(['vp9', 'vp8'], size)) ?? 'vp8')
  if (mp4 && !edit.quiet && !(await m.canEncodeAudio('aac'))) (await import('@mediabunny/aac-encoder')).registerAacEncoder()
  const target = new m.BufferTarget()
  const output = new m.Output({ target, format: mp4 ? new m.Mp4OutputFormat({ fastStart: 'in-memory' }) : new m.WebMOutputFormat() })
  const canvas = Object.assign(document.createElement('canvas'), size)
  const c = canvas.getContext('2d')!
  const conversion = await m.Conversion.init({
    input,
    output,
    tracks: 'primary',
    tags: () => ({}),
    trim: { start: edit.start, end },
    showWarnings: false,
    video: {
      codec,
      // Leaves room for the sound below the largest file size.
      quality: new m.Quality({
        bitrate: Math.round(Math.min(2_500_000, (20 * 8 * 1024 * 1024) / Math.max(1, end - edit.start) - 160_000)),
      }),
      frameRate: 30,
      forceTranscode: true,
      allowTransformationMetadata: false,
      processedWidth: size.width,
      processedHeight: size.height,
      process: (s) => {
        paint(c, (x, y, dw, dh) => s.draw(c, x, y, dw, dh), w, h, edit)
        return canvas
      },
    },
    audio: edit.quiet ? { discard: true } : { codec: mp4 ? 'aac' : 'opus' },
  })
  if (!conversion.isValid || conversion.discardedTracks.some((t) => t.reason !== 'discarded_by_user')) throw new Error('unsupported')
  conversion.onProgress = progress
  await conversion.execute()
  return new Blob([target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' })
}

/** Makes the file that is posted. */
export async function finish(file: File, edit: Edit, length: number, progress: (share: number) => void): Promise<Blob> {
  if (!file.type.startsWith('video/')) return photo(file, edit)
  try {
    const made = await film(file, edit, progress)
    if (made.size <= MAX_FILE) return made
  } catch (e) {
    if (e instanceof Error && e.message === WRONG) throw e
    console.warn('The video could not be edited here.')
  }
  // An older phone can still post the video as it is.
  const same = !edit.start && (!length || edit.end >= length - 0.2) && !edit.fill && !edit.turn && !edit.quiet && !edit.text.trim()
  if (!same) throw new Error('This phone cannot edit this video. Undo the changes and post it as it is.')
  if (file.size > MAX_FILE) throw new Error('This video is too big for this phone to make smaller. Choose a shorter one.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = mediaType(bytes)
  if (!type?.startsWith('video/')) throw new Error(WRONG)
  return new Blob([clean(bytes, type) as Uint8Array<ArrayBuffer>], { type })
}
