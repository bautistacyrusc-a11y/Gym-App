/**
 * Music from the person's own Spotify account, chosen and controlled inside Vigro. The sound comes from their
 * Spotify app: the rules of Spotify do not let an app that costs money play songs itself.
 * The sign-in stays on this device, in the local database of the account. Our server never sees it.
 */
import { useSyncExternalStore } from 'react'
import type { LocalDb } from './db.ts'

const ACCOUNTS = 'https://accounts.spotify.com'
const API = 'https://api.spotify.com/v1'
const SCOPES = 'user-read-playback-state user-modify-playback-state playlist-read-private'
const PENDING = 'vigro.spotify'

interface Token {
  access: string
  refresh: string
  until: number
}
export interface Now {
  uri: string
  title: string
  artist: string
  art: string | null
  link: string
  paused: boolean
  position: number
  duration: number
  /** When the position was read. */
  at: number
  /** Where it plays. */
  device: { id: string | null; name: string }
}
/** Something that can be chosen. */
export interface Choice {
  uri: string
  name: string
  by: string
  art: string | null
  /** The album of a song, so that music goes on after it. */
  album?: string
}
interface State {
  /** Nothing is known until the device was read. */
  link: 'unknown' | 'off' | 'on'
  now: Now | null
  busy: boolean
  problem: string | null
  /** Opens the wish in Spotify when no device was ready. */
  open: string | null
  recent: Choice[]
}
const EMPTY: State = { link: 'unknown', now: null, busy: false, problem: null, open: null, recent: [] }
let state = EMPTY
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach((f) => f())
}
export const useMusic = () =>
  useSyncExternalStore(
    (f) => (listeners.add(f), () => void listeners.delete(f)),
    () => state,
  )

let db: LocalDb | null = null
let clientId = ''
export const known = () => clientId

// Sign-in ----------------------------------------------------------------------------------------

const url64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const random = () => url64(crypto.getRandomValues(new Uint8Array(48)))
const home = () => `${location.origin}/spotify`

export async function connect(id: string, back: string) {
  const verifier = random()
  const mark = random()
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  localStorage.setItem(PENDING, JSON.stringify({ verifier, mark, back, id }))
  location.assign(
    `${ACCOUNTS}/authorize?${new URLSearchParams({
      client_id: id,
      response_type: 'code',
      redirect_uri: home(),
      state: mark,
      scope: SCOPES,
      code_challenge_method: 'S256',
      code_challenge: url64(hash),
    })}`,
  )
}
async function askToken(fields: Record<string, string>, old?: string): Promise<Token | null> {
  const r = await fetch(`${ACCOUNTS}/api/token`, { method: 'POST', body: new URLSearchParams(fields) })
  if (r.status === 400 || r.status === 401) return null
  if (!r.ok) throw new Error('Spotify does not answer. Try again in a moment.')
  const t = (await r.json()) as { access_token: string; refresh_token?: string; expires_in: number }
  return { access: t.access_token, refresh: t.refresh_token ?? old ?? '', until: Date.now() + t.expires_in * 1000 }
}
interface Pending {
  verifier: string
  mark: string
  back: string
  id: string
}
function pending(): Pending | null {
  try {
    return JSON.parse(localStorage.getItem(PENDING) ?? 'null') as Pending | null
  } catch {
    return null
  }
}
/** Spotify leads back here. Gives the page to go on with, and what went wrong. */
export async function finishConnect(local: LocalDb, query: URLSearchParams): Promise<{ back: string; problem?: string }> {
  const saved = pending()
  localStorage.removeItem(PENDING)
  const back = saved?.back.startsWith('/') && !saved.back.startsWith('//') ? saved.back : '/'
  const code = query.get('code')
  if (query.get('error')) return { back, problem: 'Spotify was not connected.' }
  if (!saved || !code || query.get('state') !== saved.mark) return { back, problem: 'That took too long. Connect Spotify again.' }
  const token = await askToken({
    grant_type: 'authorization_code',
    code,
    redirect_uri: home(),
    client_id: saved.id,
    code_verifier: saved.verifier,
  }).catch(() => null)
  if (!token) return { back, problem: 'Spotify could not be connected. Try again.' }
  await local.meta.put({ key: 'spotify', value: token })
  return { back }
}
/** Forgets what is shown, for example at sign-out. */
export function stop() {
  set(EMPTY)
}
export async function disconnect() {
  stop()
  await db?.meta.bulkDelete(['spotify', 'spotify_recent'])
  set({ ...EMPTY, link: 'off' })
}

/** One at a time over all open windows, because Spotify replaces the key that renews the sign-in. */
const token = (renew = false): Promise<string | null> =>
  navigator.locks.request('vigro-spotify', async () => {
    const local = db!
    const t = (await local.meta.get('spotify'))?.value as Token | undefined
    if (!t) return null
    if (!renew && t.until > Date.now() + 60_000) return t.access
    const next = await askToken({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: clientId }, t.refresh)
    if (next) await local.meta.put({ key: 'spotify', value: next })
    else {
      await local.meta.delete('spotify')
      set({ link: 'off', now: null, problem: 'Your Spotify sign-in has ended. Connect it again.' })
    }
    return next?.access ?? null
  })

async function api<T>(method: string, path: string, body?: object, again = false): Promise<T | null> {
  const access = await token(again)
  if (!access) throw new Error('Connect Spotify again.')
  let r: Response
  try {
    r = await fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${access}`, ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    })
  } catch {
    throw new Error('Spotify cannot be reached. Check your connection.')
  }
  if (r.status === 401 && !again) return api(method, path, body, true)
  const text = await r.text()
  if (r.ok) {
    // Commands answer with nothing, or with a word that is not data.
    try {
      return JSON.parse(text) as T
    } catch {
      return null
    }
  }
  if (r.status === 429) throw new Error('Spotify needs a short break. Try again in a minute.')
  if (r.status === 404) throw new Error(NO_DEVICE)
  if (/PREMIUM/i.test(text)) throw new Error('Spotify only allows this with Premium.')
  if (r.status === 403 && /registered|developer/i.test(text))
    throw new Error('This Spotify account is not on the list for Vigro yet. Ask the owner of the app to add it.')
  throw new Error('Spotify did not allow that. Try something else.')
}
const NO_DEVICE = 'Spotify is asleep. Open it once, then come back here.'

// Player -----------------------------------------------------------------------------------------

interface Track {
  uri: string
  name: string
  duration_ms: number
  artists?: { name: string }[]
  album?: { images: { url: string }[] }
}
const link = (uri: string) => {
  const [, kind, id] = uri.split(':')
  return `https://open.spotify.com/${kind}/${id}`
}

interface Playback {
  is_playing: boolean
  progress_ms: number | null
  device: { id: string | null; name: string }
  item: Track | null
}
/** Looks at what plays on the devices of the person. */
export async function look() {
  if (state.link !== 'on') return
  const p = await api<Playback>('GET', '/me/player').catch(() => undefined)
  if (p === undefined) return
  const t = p?.item
  set({
    now: t
      ? {
          uri: t.uri,
          title: t.name,
          artist: (t.artists ?? []).map((a) => a.name).join(', '),
          art: t.album?.images[0]?.url ?? null,
          link: link(t.uri),
          paused: !p.is_playing,
          position: p.progress_ms ?? 0,
          duration: t.duration_ms,
          at: Date.now(),
          device: p.device,
        }
      : null,
  })
}

/** Reads what this device knows. Nothing is loaded from Spotify for people who have not connected it. */
export async function open(local: LocalDb, id: string) {
  if (db !== local) stop()
  db = local
  clientId = id
  const [t, recent] = await local.meta.bulkGet(['spotify', 'spotify_recent'])
  set({ link: id && t ? 'on' : 'off', recent: (recent?.value as Choice[] | undefined) ?? [] })
  if (!id || !t) return
  await look()
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
async function act(work: () => Promise<unknown>) {
  set({ busy: true, problem: null, open: null })
  try {
    await work()
  } catch (e) {
    set({ problem: e instanceof Error ? e.message : 'Spotify did not answer.' })
  }
  set({ busy: false })
}

interface Device {
  id: string | null
  name: string
  type: string
  is_active: boolean
  is_restricted: boolean
}
/** Where music can play, the most likely one first. */
export async function devices(): Promise<{ id: string; name: string }[]> {
  const found = (await api<{ devices: Device[] }>('GET', '/me/player/devices'))?.devices ?? []
  const rank = (d: Device) => (d.is_active ? 0 : d.type === 'Smartphone' ? 1 : 2)
  return found.sort((a, b) => rank(a) - rank(b)).flatMap((d) => (d.id && !d.is_restricted ? [{ id: d.id, name: d.name }] : []))
}

export const play = (c: Choice) =>
  act(async () => {
    const recent = [c, ...state.recent.filter((x) => x.uri !== c.uri)].slice(0, 8)
    set({ recent })
    await db!.meta.put({ key: 'spotify_recent', value: recent })
    try {
      // Asked each time, because a phone that slept is gone from the list.
      const to = (await devices())[0]?.id
      if (!to) throw new Error(NO_DEVICE)
      const song = c.uri.startsWith('spotify:track:') || c.uri.startsWith('spotify:episode:')
      await api('PUT', `/me/player/play?device_id=${encodeURIComponent(to)}`, {
        ...(!song ? { context_uri: c.uri } : c.album ? { context_uri: c.album, offset: { uri: c.uri } } : { uris: [c.uri] }),
      })
    } catch (e) {
      if (e instanceof Error && e.message === NO_DEVICE) set({ open: link(c.uri) })
      throw e
    }
    await wait(500)
    await look()
  })
const command = (method: string, path: string) =>
  act(async () => {
    try {
      await api(method, `/me/player/${path}`)
    } catch (e) {
      if (e instanceof Error && e.message === NO_DEVICE) set({ open: state.now?.link ?? 'https://open.spotify.com/' })
      throw e
    }
    await wait(400)
    await look()
  })
export const toggle = async () => {
  const paused = state.now?.paused
  await command('PUT', paused ? 'play' : 'pause')
  // Spotify may still report the old state for a moment.
  if (state.now && !state.problem) set({ now: { ...state.now, paused: !paused, at: Date.now() } })
}
export const skip = () => command('POST', 'next')
export const previous = () => command('POST', 'previous')
export const move = (id: string) =>
  act(async () => {
    await api('PUT', '/me/player', { device_ids: [id], play: state.now ? !state.now.paused : false })
    await wait(600)
    await look()
  })

// Choosing ---------------------------------------------------------------------------------------

interface Found {
  uri: string
  name: string
  images?: { url: string }[] | null
  owner?: { display_name?: string | null }
  artists?: { name: string }[]
  album?: { uri: string; images: { url: string }[] }
}
const choice = (x: Found): Choice => ({
  uri: x.uri,
  name: x.name,
  by: x.artists?.map((a) => a.name).join(', ') ?? x.owner?.display_name ?? '',
  // The smallest picture that is still sharp in a list.
  art: (x.album?.images ?? x.images ?? []).slice(0, 2).at(-1)?.url ?? null,
  ...(x.album && { album: x.album.uri }),
})
// Spotify leaves empty places in its lists.
const all = (list?: { items: (Found | null)[] }) => (list?.items ?? []).flatMap((x) => (x ? [choice(x)] : []))
export const playlists = async () => all((await api<{ items: (Found | null)[] }>('GET', '/me/playlists?limit=30')) ?? undefined)
export async function search(q: string) {
  const r = await api<Record<'tracks' | 'playlists' | 'albums', { items: (Found | null)[] }>>(
    'GET',
    `/search?${new URLSearchParams({ q, type: 'track,playlist,album', limit: '6' })}`,
  )
  return { songs: all(r?.tracks), playlists: all(r?.playlists), albums: all(r?.albums) }
}
