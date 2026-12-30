import { nextMonth, type Sandbox, type SandboxAction } from '../shared/membership.ts'
/** The local test adapter cannot read or write a paid entitlement in the deployed Worker. */
export function localBilling(req: Request, env: { PLUS?: string; GOOGLE_CLIENT_ID: string }) {
  return (
    env.PLUS === 'test' &&
    env.GOOGLE_CLIENT_ID === 'local-client' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(req.url).hostname) &&
    /(?:^|;\s*)plus=on(?:;|$)/.test(req.headers.get('cookie') ?? '')
  )
}

export interface LocalState extends Sandbox {
  trialEnd: string
}
export function transition(state: LocalState, action: SandboxAction, now: number): LocalState | null {
  const { status, paidUntil, trialEnd } = state
  const trial = Date.parse(trialEnd) > now
  const paid = paidUntil !== null && Date.parse(paidUntil) > now
  const next = (status: Sandbox['status'], until: string | null = null) => ({
    ...state,
    revision: state.revision + 1,
    status,
    paidUntil: until,
  })
  if (action === 'end-trial' && trial) return { ...next('free'), trialEnd: new Date(now).toISOString() }
  if (action === 'checkout' && !trial && !paid && status !== 'pending') return next('pending')
  if (action === 'approve' && status === 'pending') return next('active', nextMonth(now))
  if (action === 'decline' && status === 'pending') return next('declined')
  if (action === 'cancel' && paid && (status === 'active' || status === 'overdue')) return next('ending', paidUntil)
  if (action === 'expire' && paid && (status === 'ending' || status === 'overdue')) return next('expired')
  if (action === 'miss' && paid && status === 'active') return next('overdue', paidUntil)
  if (action === 'recover' && paid && status === 'overdue') return next('active', paidUntil)
  if (action === 'renew' && paid && status === 'active') return next('active', nextMonth(Date.parse(paidUntil)))
  return null
}
