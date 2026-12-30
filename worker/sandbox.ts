import { MONTHLY_PHP, type SandboxAction } from '../shared/membership.ts'
import { HttpError, type Env } from './env.ts'

import { localBilling, transition, type LocalState } from './sandbox-state.ts'
export async function localState(db: D1Database, user: string, trialEnd: string): Promise<LocalState> {
  // Created only in the local emulator. This is deliberately outside both migrations and sync.
  await db
    .prepare(
      `create table if not exists sandbox_memberships (
    user_id text primary key references users(id) on delete cascade,
    revision integer not null, status text not null, paid_until text, trial_end text not null
  ) strict`,
    )
    .run()
  const record = await db
    .prepare('select revision, status, paid_until as paidUntil, trial_end as trialEnd from sandbox_memberships where user_id = ?')
    .bind(user)
    .first<LocalState>()
  return record ?? { revision: 0, status: 'free', paidUntil: null, trialEnd }
}

export async function sandboxAction(req: Request, env: Env, user: string, body: unknown) {
  if (!localBilling(req, env)) throw new HttpError(404, 'not-found')
  if (!body || typeof body !== 'object') throw new HttpError(400, 'bad-request')
  const input = body as { action: SandboxAction; revision: number; consent?: boolean; monthlyPhp?: number }
  if (input.action === 'checkout' && (input.consent !== true || input.monthlyPhp !== MONTHLY_PHP)) throw new HttpError(400, 'consent')
  const trialEnd = await env.DB.prepare('select until from plus where user_id = ?').bind(user).first<string>('until')
  if (!trialEnd) throw new HttpError(409, 'trial-required')
  const state = await localState(env.DB, user, trialEnd)
  if (input.revision !== state.revision) throw new HttpError(409, 'membership-changed')
  const next = transition(state, input.action, Date.now())
  if (!next) throw new HttpError(409, 'membership-changed')
  // Compare and swap. Two tabs cannot complete the same checkout twice or cancel a later period.
  const r = await env.DB.prepare(
    `insert into sandbox_memberships (user_id,revision,status,paid_until,trial_end)
    values (?,?,?,?,?) on conflict(user_id) do update set revision=excluded.revision, status=excluded.status,
    paid_until=excluded.paid_until, trial_end=excluded.trial_end where sandbox_memberships.revision=?`,
  )
    .bind(user, next.revision, next.status, next.paidUntil, next.trialEnd, state.revision)
    .run()
  if (!r.meta.changes) throw new HttpError(409, 'membership-changed')
}
