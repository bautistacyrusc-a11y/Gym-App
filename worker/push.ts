/** Web push (RFC 8030, 8188, 8291 and 8292): messages that arrive while the app is closed. */
import { DurableObject } from 'cloudflare:workers'
import { HttpError, type Env } from './env.ts'
import { nextAt } from './next.ts'

export interface Message {
  title: string
  body: string
  /** A newer message with the same tag takes the place of the older one. */
  tag: string
  url: string
}
interface Device {
  endpoint: string
  p256dh: string
  auth: string
}
const text = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** The key pair that proves messages come from this app. Made on first use and never sent out of the server. */
async function keys(db: D1Database) {
  const read = () => db.prepare("select value from app_meta where key = 'push-key'").first<string>('value')
  let stored = await read()
  if (!stored) {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    await db
      .prepare("insert into app_meta (key, value) values ('push-key', ?) on conflict do nothing")
      .bind(JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)))
      .run()
    stored = (await read())!
  }
  const jwk = JSON.parse(stored) as JsonWebKey
  return {
    open: b64(join(new Uint8Array([4]), unb64(jwk.x!), unb64(jwk.y!))),
    sign: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']),
  }
}
export const pushKey = async (db: D1Database) => ({ key: (await keys(db)).open })

/** Only the message services of browsers. The address comes from the client, so nothing else may be called. */
const SERVICES = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/
function allowed(endpoint: string, env: Env) {
  try {
    const url = new URL(endpoint)
    return (
      (url.protocol === 'https:' && !url.port && SERVICES.test(url.hostname)) ||
      (!!env.PUSH_TEST_ORIGIN && url.origin === env.PUSH_TEST_ORIGIN)
    )
  } catch {
    return false
  }
}
const size = (s: string) => {
  try {
    return unb64(s).length
  } catch {
    return 0
  }
}

export async function addDevice(env: Env, userId: string, body: unknown) {
  const b = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null
  const [endpoint, p256dh, auth] = [b?.endpoint, b?.keys?.p256dh, b?.keys?.auth]
  if (typeof endpoint !== 'string' || typeof p256dh !== 'string' || typeof auth !== 'string') throw new HttpError(400, 'bad-request')
  if (!allowed(endpoint, env) || size(p256dh) !== 65 || size(auth) !== 16) throw new HttpError(400, 'device')
  await env.DB.batch([
    env.DB.prepare(
      `insert into push_devices (endpoint, user_id, p256dh, auth, created_at) values (?, ?, ?, ?, ?)
       on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = excluded.created_at`,
    ).bind(endpoint, userId, p256dh, auth, new Date().toISOString()),
    // Old phones and browsers fall away.
    env.DB.prepare(
      'delete from push_devices where user_id = ?1 and endpoint not in (select endpoint from push_devices where user_id = ?1 order by created_at desc limit 8)',
    ).bind(userId),
  ])
  await clock(env, userId).plan(userId)
  return {}
}
export async function dropDevice(env: Env, userId: string, body: unknown) {
  const endpoint = (body as { endpoint?: unknown } | null)?.endpoint
  if (typeof endpoint !== 'string') throw new HttpError(400, 'bad-request')
  await env.DB.prepare('delete from push_devices where endpoint = ? and user_id = ?').bind(endpoint, userId).run()
  return {}
}

async function derive(secret: ArrayBuffer | Uint8Array, salt: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource },
      key,
      bytes * 8,
    ),
  )
}
/** Locks a message so only the device can read it, not the service that carries it. */
async function lock(d: Device, m: Message) {
  const theirs = unb64(d.p256dh)
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const mine = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)
  const point = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: point } as unknown as SubtleCryptoDeriveKeyAlgorithm,
    pair.privateKey,
    256,
  )
  const secret = await derive(shared, unb64(d.auth), join(text.encode('WebPush: info\0'), theirs, mine), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey(
    'raw',
    await derive(secret, salt, text.encode('Content-Encoding: aes128gcm\0'), 16),
    'AES-GCM',
    false,
    ['encrypt'],
  )
  const iv = await derive(secret, salt, text.encode('Content-Encoding: nonce\0'), 12)
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text.encode(JSON.stringify(m)), new Uint8Array([2])))
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, new Uint8Array(sealed))
}

/** Sends a message to every device of a person and counts where it arrived. A device that is gone is forgotten. */
export async function tell(env: Env, userId: string, m: Message, seconds = 3600) {
  const { results } = await env.DB.prepare('select endpoint, p256dh, auth from push_devices where user_id = ?').bind(userId).all<Device>()
  if (!results.length) return 0
  const { open, sign } = await keys(env.DB)
  const sent = await Promise.all(
    results.map(async (d) => {
      try {
        const claims = {
          aud: new URL(d.endpoint).origin,
          exp: Math.floor(Date.now() / 1000) + 12 * 3600,
          sub: 'https://github.com/bautistacyrusc-a11y/Gym-App',
        }
        const head = [{ typ: 'JWT', alg: 'ES256' }, claims].map((x) => b64(text.encode(JSON.stringify(x)))).join('.')
        const proof = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sign, text.encode(head)))
        const r = await fetch(d.endpoint, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            authorization: `vapid t=${head}.${proof}, k=${open}`,
            'content-encoding': 'aes128gcm',
            'content-type': 'application/octet-stream',
            ttl: String(seconds),
            urgency: 'high',
          },
          body: await lock(d, m),
        })
        await r.body?.cancel()
        if (r.status === 404 || r.status === 410) await env.DB.prepare('delete from push_devices where endpoint = ?').bind(d.endpoint).run()
        else if (!r.ok) console.error('Push refused:', r.status)
        return r.ok
      } catch (e) {
        console.error('Push failed:', e instanceof Error ? e.name : 'unknown')
        return false
      }
    }),
  )
  return sent.filter(Boolean).length
}

export const clock = (env: Env, userId: string) => env.CLOCK.get(env.CLOCK.idFromName(userId))

/** One small clock for each person. It wakes the server at the end of a rest and on the morning of a training day. */
export class Clock extends DurableObject<Env> {
  private async arm() {
    const times = [await this.ctx.storage.get<number>('rest'), await this.ctx.storage.get<number>('daily')].filter((t) => t !== undefined)
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times))
    else await this.ctx.storage.deleteAlarm()
  }
  /** Reads when the daily reminder is wanted. */
  async plan(userId: string) {
    await this.ctx.storage.put('user', userId)
    const s = await this.env.DB.prepare(
      'select reminder_time, timezone from user_settings where user_id = ? and reminders_enabled = 1 and exists (select 1 from push_devices d where d.user_id = user_settings.user_id)',
    )
      .bind(userId)
      .first<{ reminder_time: string; timezone: string }>()
    if (s) await this.ctx.storage.put('daily', nextAt(s.reminder_time, s.timezone || 'UTC'))
    else await this.ctx.storage.delete('daily')
    await this.arm()
  }
  async rest(userId: string, at: number | null, url: string) {
    await this.ctx.storage.put({ user: userId, url })
    if (at) await this.ctx.storage.put('rest', at)
    else await this.ctx.storage.delete('rest')
    await this.arm()
  }
  /** A test message may be sent once in ten seconds. */
  async mayTest() {
    const now = Date.now()
    if (((await this.ctx.storage.get<number>('tested')) ?? 0) > now - 10_000) return false
    await this.ctx.storage.put('tested', now)
    return true
  }
  async forget() {
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }
  override async alarm() {
    const now = Date.now()
    const all = await this.ctx.storage.get<string | number>(['user', 'rest', 'daily', 'url'])
    const user = all.get('user') as string | undefined
    if (!user) return
    if (((all.get('rest') as number | undefined) ?? Infinity) <= now + 500) {
      await this.ctx.storage.delete('rest')
      await tell(
        this.env,
        user,
        { title: 'Rest is over', body: 'Time for your next set.', tag: 'gymlog-timer', url: String(all.get('url') ?? '/') },
        60,
      )
    }
    if (((all.get('daily') as number | undefined) ?? Infinity) <= now + 500) {
      const s = await this.env.DB.prepare('select timezone from user_settings where user_id = ?').bind(user).first<{ timezone: string }>()
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: s?.timezone || 'UTC' }).format(now)
      const planned = await this.env.DB.prepare(
        `select r.name from scheduled_sessions s join routines r on r.id = s.routine_id
         where s.user_id = ? and s.scheduled_on = ? and s.status = 'planned' and s.workout_id is null and s.deleted_at is null limit 1`,
      )
        .bind(user, today)
        .first<{ name: string }>()
      if (planned) await tell(this.env, user, { title: 'Training today', body: planned.name, tag: 'gymlog-reminder', url: '/' }, 6 * 3600)
      await this.plan(user)
    } else await this.arm()
  }
}

/** Lets someone see for themselves that messages reach this phone. */
export async function testPush(env: Env, userId: string) {
  if (!(await clock(env, userId).mayTest())) throw new HttpError(429, 'slow-down')
  return {
    sent: await tell(
      env,
      userId,
      { title: 'It works', body: 'Vigro can reach this device.', tag: 'vigro-test', url: '/notifications' },
      60,
    ),
  }
}
export async function setRest(env: Env, userId: string, body: unknown) {
  const b = body as { at?: unknown; url?: unknown } | null
  const at = b?.at
  const ok = at === null || (typeof at === 'number' && at > Date.now() - 5000 && at < Date.now() + 2 * 3600_000)
  if (!ok || (at !== null && (typeof b?.url !== 'string' || !/^\/workout\/[\w-]{1,60}$/.test(b.url))))
    throw new HttpError(400, 'bad-request')
  await clock(env, userId).rest(userId, at, at === null ? '/' : (b!.url as string))
  return {}
}
