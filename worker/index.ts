import { sandboxAction } from './sandbox.ts'
import { clearSession, extendSession, finishSignIn, isFresh, readSession, startSignIn } from './auth.ts'
import { community, forgetFiles, media } from './community.ts'
import { HttpError, json, type Env } from './env.ts'
import { reportFood, searchFoods } from './foods.ts'
import { plusOf, plusOn, startTrial } from './plus.ts'
import { addDevice, Clock, clock, dropDevice, pushKey, setRest } from './push.ts'
import { ready } from './setup.ts'
import { muscles, pull, push } from './sync.ts'

export { Clock }

export default {
  async fetch(req, env, ctx) {
    const { pathname } = new URL(req.url)
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try {
      return await route(req, env, ctx, pathname.slice(4))
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      // The message of a database error can name columns, never the values in them.
      console.error('Request failed:', req.method, pathname, e instanceof Error ? e.message : 'unknown')
      return json({ error: 'server' }, 500)
    }
  },
} satisfies ExportedHandler<Env>

async function route(req: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  const at = `${req.method} ${path}`
  if (at === 'GET /auth/google') return startSignIn(req, env)
  await ready(env.DB)
  // Google posts here from its own site. A random value in a cookie proves that we asked.
  if (at === 'POST /auth/callback') return finishSignIn(req, env)
  if (req.method !== 'GET' && req.headers.get('origin') !== new URL(req.url).origin) throw new HttpError(403, 'origin')

  const session = await readSession(req, env)
  if (at === 'GET /me') return json({ id: session.userId, email: session.email }, 200, await extendSession(req, env, session))
  // Pictures and videos are fetched by the page itself, which cannot add headers.
  if (req.method === 'GET' && path.startsWith('/media/')) return media(req, env, session.userId, path.slice('/media/'.length))
  // The app names the account whose log it holds. Another account's cookie must not receive it.
  if (req.headers.get('x-account') !== session.userId) throw new HttpError(401, 'other-account')

  if (at === 'POST /sync/pull') return json(await pull(env.DB, session.userId, await body(req)))
  if (req.method === 'POST' && path.startsWith('/sync/push/')) {
    const table = path.slice('/sync/push/'.length)
    const saved = await push(env.DB, session.userId, table, await body(req))
    // The time or timezone of the daily reminder may have changed.
    if (table === 'user_settings') ctx.waitUntil(clock(env, session.userId).plan(session.userId))
    return json(saved)
  }
  if (at === 'POST /foods/search') return json(await searchFoods(env.DB, session.userId, await body(req)))
  if (at === 'POST /foods/report') return json(await reportFood(env.DB, session.userId, await body(req)))
  if (req.method === 'POST' && path.startsWith('/community/'))
    return json(await community(req, env, ctx, session.userId, path.slice('/community/'.length), () => body(req)))
  if (at === 'GET /push/key') return json(await pushKey(env.DB))
  if (at === 'POST /push/device') return json(await addDevice(env, session.userId, await body(req)))
  if (at === 'DELETE /push/device') return json(await dropDevice(env, session.userId, await body(req)))
  if (at === 'POST /push/rest') return json(await setRest(env, session.userId, await body(req)))
  if (at === 'POST /plus/sandbox') {
    await sandboxAction(req, env, session.userId, await body(req))
    return json(await plusOf(req, env, session.userId))
  }
  if (at === 'GET /plus') return json(await plusOf(req, env, session.userId))
  if (at === 'POST /plus/trial') return json(await startTrial(req, env, session.userId))
  // Spotify allows this connection only in an app that costs nothing, unless it approves the business behind it.
  if (at === 'GET /music') return json({ clientId: plusOn(req, env) ? '' : (env.SPOTIFY_CLIENT_ID ?? '') })
  if (at === 'GET /muscles') return json(await muscles(env.DB))
  if (at === 'POST /auth/sign-out') {
    await env.DB.prepare('delete from sessions where token_hash = ?').bind(session.hash).run()
    return json({}, 200, { 'set-cookie': clearSession() })
  }
  if (at === 'DELETE /account') {
    if (!isFresh(session)) throw new HttpError(403, 'confirm')
    await forgetFiles(env, session.userId)
    await clock(env, session.userId).forget()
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
