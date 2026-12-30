import type { PlusAnswer } from '../shared/membership.ts'
import { localBilling } from './sandbox-state.ts'
import { localState } from './sandbox.ts'
import { HttpError, type Env } from './env.ts'

const TRIAL_DAYS = 14
/** Local tests turn it on for themselves with a cookie. */
export const plusOn = (req: Request, env: Env) =>
  env.PLUS === 'on' || (env.PLUS === 'test' && /(?:^|;\s*)plus=on(?:;|$)/.test(req.headers.get('cookie') ?? ''))

export async function plusOf(req: Request, env: Env, userId: string): Promise<PlusAnswer> {
  if (!plusOn(req, env)) return { on: false, until: null }
  const until = await env.DB.prepare('select until from plus where user_id = ?').bind(userId).first<string>('until')
  if (until && localBilling(req, env)) {
    const { trialEnd, ...sandbox } = await localState(env.DB, userId, until)
    return { on: true, until: trialEnd, sandbox }
  }
  return { on: true, until }
}
export async function startTrial(req: Request, env: Env, userId: string): Promise<PlusAnswer> {
  if (!plusOn(req, env)) throw new HttpError(403, 'plus-off')
  const now = Date.now()
  const r = await env.DB.prepare('insert into plus (user_id, trial_started_at, until) values (?, ?, ?) on conflict (user_id) do nothing')
    .bind(userId, new Date(now).toISOString(), new Date(now + TRIAL_DAYS * 86_400_000).toISOString())
    .run()
  if (!r.meta.changes) throw new HttpError(409, 'trial-used')
  return plusOf(req, env, userId)
}
