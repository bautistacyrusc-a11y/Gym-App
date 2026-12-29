import { call, type Reply } from '../lib/api.ts'
import { clean, mediaType } from '../lib/media.ts'

export const KINDS = { strong: 'Strong', fire: 'Fire', love: 'Love', clap: 'Well done', wow: 'Wow', laugh: 'Funny' } as const
export type Kind = keyof typeof KINDS
export interface SharedWorkout {
  name: string
  minutes: number
  sets: number
  exercises: string[]
}
export interface Post {
  id: string
  caption: string
  workout: SharedWorkout | null
  created_at: string
  author: string
  name: string
  comments: number
  mine: Kind | null
  reactions: Partial<Record<Kind, number>>
  media: { id: string; type: string }[]
}
export interface Comment {
  id: string
  text: string
  created_at: string
  author: string
  name: string
}
export interface Me {
  id: string
  name: string
  moderator?: boolean
}
export interface Feed {
  me: Me | null
  posts: Post[]
  more: boolean
}

export const ask = <T>(account: string, path: string, body: object = {}) => call<T>('POST', `/community/${path}`, { account, body })
export const mediaUrl = (id: string) => `/api/media/${id}`

const WHY: Record<string, string> = {
  offline: 'You are offline. Try again when you are connected.',
  taken: 'Someone already uses that name. Try another one.',
  name: 'Use 2 to 24 letters or numbers.',
  'slow-down': 'That is a lot for one day. Try again tomorrow.',
  'too-large': 'That file is too big. Make the video shorter, up to about 30 seconds.',
  file: 'That kind of file cannot be posted. Use a photo or a video.',
  full: 'There is no room for new pictures and videos at the moment. You can still post words.',
  'not-found': 'That post is no longer there.',
  'too-long': 'That text is too long.',
  'other-account': 'Your sign-in has expired. Sign in again.',
}
export const why = (r: Reply<unknown>) => (r.ok ? '' : (WHY[r.code] ?? 'That did not work. Try again.'))

const MAX = 24 * 1024 * 1024
const SIDE = 1440
/** Gets a file ready to send: photos become smaller, and the place where it was taken is removed before it leaves the phone. */
export async function prepare(file: File): Promise<Blob> {
  if (file.type.startsWith('video/')) {
    if (file.size > MAX) throw new Error(WHY['too-large'])
    const bytes = new Uint8Array(await file.arrayBuffer())
    const type = mediaType(bytes)
    if (!type?.startsWith('video/')) throw new Error(WHY.file)
    return new Blob([clean(bytes, type) as Uint8Array<ArrayBuffer>], { type })
  }
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error(WHY.file)
  })
  const k = Math.min(1, SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(picture.width * k))
  canvas.height = Math.max(1, Math.round(picture.height * k))
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error(WHY.file))), 'image/jpeg', 0.82))
}
export async function send(account: string, blob: Blob): Promise<string> {
  let r: Response
  try {
    r = await fetch('/api/community/media', { method: 'POST', headers: { 'x-account': account }, body: blob })
  } catch {
    throw new Error(WHY.offline)
  }
  const data = (await r.json().catch(() => null)) as { id?: string; error?: string } | null
  if (!r.ok || !data?.id) throw new Error(WHY[data?.error ?? ''] ?? 'That did not work. Try again.')
  return data.id
}
