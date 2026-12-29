import { clearSession, extendSession, finishSignIn, isFresh, readSession, startSignIn } from './auth.ts'
import { HttpError, json, type Env } from './env.ts'
import { reportFood, searchFoods } from './foods.ts'
import { ready } from './setup.ts'
import { muscles, pull, push } from './sync.ts'

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url)
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try {
      return await route(req, env, pathname.slice(4))
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      // The message of a database error can name columns, never the values in them.
      console.error('Request failed:', req.method, pathname, e instanceof Error ? e.message : 'unknown')
      return json({ error: 'server' }, 500)
    }
  },
} satisfies ExportedHandler<Env>

async function route(req: Request, env: Env, path: string): Promise<Response> {
  const at = `${req.method} ${path}`
  if (at === 'GET /auth/google') return startSignIn(req, env)
  await ready(env.DB)
  // Google posts here from its own site. A random value in a cookie proves that we asked.
  if (at === 'POST /auth/callback') return finishSignIn(req, env)
  if (req.method !== 'GET' && req.headers.get('origin') !== new URL(req.url).origin) throw new HttpError(403, 'origin')

  const session = await readSession(req, env)
  if (at === 'GET /me') return json({ id: session.userId, email: session.email }, 200, await extendSession(req, env, session))
  // The app names the account whose log it holds. Another account's cookie must not receive it.
  if (req.headers.get('x-account') !== session.userId) throw new HttpError(401, 'other-account')

  if (at === 'POST /sync/pull') return json(await pull(env.DB, session.userId, await body(req)))
  if (req.method === 'POST' && path.startsWith('/sync/push/'))
    return json(await push(env.DB, session.userId, path.slice('/sync/push/'.length), await body(req)))
  if (at === 'POST /foods/search') return json(await searchFoods(env.DB, session.userId, await body(req)))
  if (at === 'POST /foods/report') return json(await reportFood(env.DB, session.userId, await body(req)))
  if (at === 'GET /muscles') return json(await muscles(env.DB))
  if (at === 'POST /auth/sign-out') {
    await env.DB.prepare('delete from sessions where token_hash = ?').bind(session.hash).run()
    return json({}, 200, { 'set-cookie': clearSession() })
  }
  if (at === 'DELETE /account') {
    if (!isFresh(session)) throw new HttpError(403, 'confirm')
    // Every table that belongs to a person refers to this row, so all of it goes in one step.
    await env.DB.prepare('delete from users where id = ?').bind(session.userId).run()
    return json({}, 200, { 'set-cookie': clearSession() })
  }
  throw new HttpError(404, 'not-found')
}

async function body(req: Request): Promise<unknown> {
  const text = await req.text()
  // One value given to the database may hold 2 MB. The app answers this by sending fewer rows.
  if (text.length > 1_500_000) throw new HttpError(413, 'too-large')
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(400, 'bad-request')
  }
}
