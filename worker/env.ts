import type { Clock } from './push.ts'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  /** Pictures and videos of the community. */
  MEDIA: KVNamespace
  /** Wakes the server for rest timers and reminders. */
  CLOCK: DurableObjectNamespace<Clock>
  /** Public OAuth client id from Google Cloud. Sign-in is off while it is empty. */
  GOOGLE_CLIENT_ID: string
  /** Public client id of a Spotify app. Without it, music is a pasted link. */
  SPOTIFY_CLIENT_ID?: string
  /** "on" offers Vigro Plus. Anything else keeps every feature free. */
  PLUS?: string
  /** Only set for local work and tests, where a stand-in takes Google's place. */
  GOOGLE_AUTH_URL?: string
  GOOGLE_CERTS_URL?: string
  PUSH_TEST_ORIGIN?: string
}

export class HttpError extends Error {
  status: number
  constructor(status: number, code: string) {
    super(code)
    this.status = status
  }
}
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  })
