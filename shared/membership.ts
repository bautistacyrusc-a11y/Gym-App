export const MONTHLY_PHP = 79
export type SandboxAction = 'end-trial' | 'checkout' | 'approve' | 'decline' | 'cancel' | 'expire' | 'miss' | 'recover' | 'renew'
export interface Sandbox {
  revision: number
  status: 'free' | 'pending' | 'declined' | 'active' | 'ending' | 'overdue' | 'expired'
  paidUntil: string | null
}
export interface PlusAnswer {
  on: boolean
  /** The real trial is never extended by a purchase. */
  until: string | null
  sandbox?: Sandbox
}

/** A calendar month in UTC, clamping the day to the last day of shorter months. For local previews only. */
export function nextMonth(ms: number) {
  const d = new Date(ms)
  const day = d.getUTCDate()
  d.setUTCMonth(d.getUTCMonth() + 2, 0)
  d.setUTCDate(Math.min(day, d.getUTCDate()))
  return d.toISOString()
}
