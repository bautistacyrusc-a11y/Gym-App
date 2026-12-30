import { MONTHLY_PHP, type PlusAnswer, type Sandbox } from '../../shared/membership.ts'
export type { PlusAnswer } from '../../shared/membership.ts'
import { roleFor } from './muscles.ts'
import { PARTS } from './parts.ts'
import type { Muscle, MuscleRole } from '../data/types.ts'

export const PRICE = 'Php ' + MONTHLY_PHP
export const TRIAL_DAYS = 14
/** How many own workouts the free plan keeps next to the plans. */
export const FREE_ROUTINES = 3

export interface Plus {
  on: boolean
  /** Whether the paid features are open. They are open to everyone while Plus is not offered. */
  has: boolean
  until: string | null
  /** False for the moment in which the device still looks up what it knows. */
  ready: boolean
  sandbox?: Sandbox
}
export function readPlus(a: PlusAnswer | null | undefined, now: number): Plus {
  if (!a?.on) return { on: false, has: true, until: null, ready: a !== undefined }
  let sandbox = a.sandbox
  if (sandbox?.paidUntil && Date.parse(sandbox.paidUntil) <= now) sandbox = { ...sandbox, status: 'expired', paidUntil: null }
  const until = sandbox?.paidUntil ?? a.until
  return { ready: true, on: true, has: until !== null && Date.parse(until) > now, until, sandbox }
}

export interface PartWork {
  id: string
  name: string
  primary: number
  assisting: number
}
/** Working sets for each part of the body. A set counts once for a part, also when it works several of its muscles. */
export function workByPart(entries: { roles: MuscleRole[]; working: number }[], muscles: Map<string, Muscle>): PartWork[] {
  return PARTS.map((p) => {
    const out = { id: p.id, name: p.name, primary: 0, assisting: 0 }
    for (const e of entries) {
      const roles = p.groups.map((g) => roleFor(e.roles, { groupId: g } as never, muscles))
      if (roles.includes('primary')) out.primary += e.working
      else if (roles.includes('assisting')) out.assisting += e.working
    }
    return out
  })
}
