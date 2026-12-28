/**
 * Sign-in with Google (OpenID Connect, ID token sent by form post) and cookie sessions.
 * Only the client id is needed. Google signs the token, and it is checked here before use.
 */
import { HttpError, type Env } from './env.ts'

const SESSION = '__Host-session'
const FLOW = '__Host-signin'
const DAY = 86_400
const SESSION_DAYS = 90
/** Deleting an account needs a Google sign-in this recent. */
export const FRESH_SECONDS = 300

export interface Session {
  userId: string
  email: string
  authenticatedAt: number
  expiresAt: number
  hash: string
}
interface Flow {
  state: string
  nonce: string
  back: string
  as: string | null
}

const seconds = () => Math.floor(Date.now() / 1000)
const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)))
const sha256 = async (s: string) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))

function cookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=')
  }
  return null
}
const setCookie = (name: string, value: string, maxAge: number, sameSite = 'Lax') =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`
export const clearSession = () => setCookie(SESSION, '', 0)

/** Only addresses inside this app, so the link cannot send anyone elsewhere. */
const inside = (path: string | null) => (path && /^\/(?![/\\])[^\s\\]*$/.test(path) ? path : '/')
function withProblem(back: string, code: string) {
  const url = new URL(back, 'https://app')
  url.searchParams.set('problem', code)
  return url.pathname + url.search + url.hash
}
function redirect(to: string, cookies: string[]) {
  const headers = new Headers({ location: to, 'cache-control': 'no-store' })
  for (const c of cookies) headers.append('set-cookie', c)
  return new Response(null, { status: 303, headers })
}

/** Step 1: go to Google. `as` names the account that must come back, for confirming who someone is. */
export function startSignIn(req: Request, env: Env): Response {
  const url = new URL(req.url)
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    url.protocol = 'https:'
    return redirect(url.href, [])
  }
  const back = inside(url.searchParams.get('back'))
  if (!env.GOOGLE_CLIENT_ID) return redirect(withProblem(back, 'setup'), [])
  const flow: Flow = { state: random(), nonce: random(), back, as: url.searchParams.get('as') }
  const to = new URL(env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth')
  to.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/api/auth/callback`,
    response_type: 'id_token',
    response_mode: 'form_post',
    scope: 'openid email',
    state: flow.state,
    nonce: flow.nonce,
    prompt: 'select_account',
  }).toString()
  // Google answers with a post from its own site, which only carries cookies marked SameSite=None.
  return redirect(to.href, [setCookie(FLOW, b64(new TextEncoder().encode(JSON.stringify(flow))), 600, 'None')])
}

/** Step 2: Google posts the signed token here. */
export async function finishSignIn(req: Request, env: Env): Promise<Response> {
  const clear = setCookie(FLOW, '', 0, 'None')
  let flow: Flow
  try {
    flow = JSON.parse(new TextDecoder().decode(unb64(cookie(req, FLOW)!))) as Flow
  } catch {
    return redirect('/?problem=expired', [clear])
  }
  const back = inside(flow.back)
  const fail = (code: string) => redirect(withProblem(back, code), [clear])
  const form = await req.formData()
  if (!flow.state || form.get('state') !== flow.state) return fail('expired')
  if (form.get('error')) return fail('cancelled')
  let who: { sub: string; email: string }
  try {
    who = await verifyIdToken(String(form.get('id_token') ?? ''), flow.nonce, env)
  } catch (e) {
    console.warn('Sign-in refused:', e instanceof Error ? e.message : 'unknown')
    return fail('failed')
  }
  if (flow.as) {
    const known = await env.DB.prepare('select id from users where google_sub = ?').bind(who.sub).first<string>('id')
    if (known !== flow.as) return fail('account')
  }
  const user = (await env.DB.prepare(
    'insert into users (id, google_sub, email) values (?, ?, ?) on conflict (google_sub) do update set email = excluded.email returning id',
  )
    .bind(crypto.randomUUID(), who.sub, who.email)
    .first<string>('id'))!
  const token = random()
  const now = seconds()
  const old = cookie(req, SESSION)
  await env.DB.batch([
    env.DB.prepare('insert into profiles (id, user_id) values (?1, ?1) on conflict do nothing').bind(user),
    env.DB.prepare('insert into user_settings (id, user_id) values (?1, ?1) on conflict do nothing').bind(user),
    env.DB.prepare('delete from sessions where expires_at < ? or token_hash = ?').bind(now, old ? await sha256(old) : ''),
    env.DB.prepare('insert into sessions (token_hash, user_id, authenticated_at, expires_at) values (?, ?, ?, ?)').bind(
      await sha256(token),
      user,
      now,
      now + SESSION_DAYS * DAY,
    ),
  ])
  return redirect(back, [clear, setCookie(SESSION, token, SESSION_DAYS * DAY)])
}

type Key = JsonWebKey & { kid: string }
let certs: { keys: Key[]; url: string; until: number } | null = null
async function signingKey(kid: string, env: Env): Promise<Key> {
  const url = env.GOOGLE_CERTS_URL || 'https://www.googleapis.com/oauth2/v3/certs'
  const find = () => (certs?.url === url ? certs.keys.find((k) => k.kid === kid) : undefined)
  if (!find() || certs!.until < seconds()) {
    const r = await fetch(url)
    if (!r.ok) throw new Error('signing keys unavailable')
    certs = { keys: ((await r.json()) as { keys: Key[] }).keys, url, until: seconds() + 3600 }
  }
  const key = find()
  if (!key) throw new Error('unknown signing key')
  return key
}

async function verifyIdToken(token: string, nonce: string, env: Env) {
  const [head, body, signature] = token.split('.')
  if (!head || !body || !signature) throw new Error('no token')
  const read = (s: string) => JSON.parse(new TextDecoder().decode(unb64(s))) as Record<string, unknown>
  const { alg, kid } = read(head)
  if (alg !== 'RS256') throw new Error('wrong algorithm')
  const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
  const key = await crypto.subtle.importKey('jwk', await signingKey(String(kid), env), rsa, false, ['verify'])
  if (!(await crypto.subtle.verify(rsa, key, unb64(signature), new TextEncoder().encode(`${head}.${body}`))))
    throw new Error('bad signature')
  const claims = read(body)
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') throw new Error('wrong issuer')
  if (claims.aud !== env.GOOGLE_CLIENT_ID) throw new Error('wrong audience')
  if (typeof claims.exp !== 'number' || claims.exp < seconds()) throw new Error('token expired')
  if (claims.nonce !== nonce) throw new Error('wrong nonce')
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('no subject')
  if (typeof claims.email !== 'string' || claims.email_verified !== true) throw new Error('email not verified')
  return { sub: claims.sub, email: claims.email }
}

export async function readSession(req: Request, env: Env): Promise<Session> {
  const token = cookie(req, SESSION)
  const hash = token && (await sha256(token))
  const row =
    hash &&
    (await env.DB.prepare(
      'select s.user_id, u.email, s.authenticated_at, s.expires_at from sessions s join users u on u.id = s.user_id where s.token_hash = ? and s.expires_at > ?',
    )
      .bind(hash, seconds())
      .first<{ user_id: string; email: string; authenticated_at: number; expires_at: number }>())
  if (!row) throw new HttpError(401, 'signed-out')
  return { userId: row.user_id, email: row.email, authenticatedAt: row.authenticated_at, expiresAt: row.expires_at, hash }
}
export const isFresh = (s: Session) => s.authenticatedAt >= seconds() - FRESH_SECONDS

/** Keeps someone who uses the app signed in. Returns the cookie to send, if it was extended. */
export async function extendSession(req: Request, env: Env, s: Session): Promise<Record<string, string>> {
  if (s.expiresAt - seconds() > (SESSION_DAYS - 30) * DAY) return {}
  await env.DB.prepare('update sessions set expires_at = ? where token_hash = ?')
    .bind(seconds() + SESSION_DAYS * DAY, s.hash)
    .run()
  return { 'set-cookie': setCookie(SESSION, cookie(req, SESSION)!, SESSION_DAYS * DAY) }
}
