import { call, type Reply } from '../lib/api.ts'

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
  tags: { id: string; name: string }[]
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
  'too-large': 'That file is too big. Make the video shorter.',
  file: 'That kind of file cannot be posted. Use a photo or a video.',
  full: 'There is no room for new pictures and videos at the moment. You can still post words.',
  'not-found': 'That post is no longer there.',
  'too-long': 'That text is too long.',
  'other-account': 'Your sign-in has expired. Sign in again.',
}
export const why = (r: Reply<unknown>) => (r.ok ? '' : (WHY[r.code] ?? 'That did not work. Try again.'))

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
