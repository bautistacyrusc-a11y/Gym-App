import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { nextMonth, type SandboxAction } from '../../shared/membership.ts'
import { useApp } from '../app-context.tsx'
import { PRICE, type Plus } from '../lib/plus.ts'
import { Page } from '../shell/Page.tsx'
import { Check } from '../ui/Fields.tsx'

export const exactDate = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })

export function planName(plus: Plus) {
  if (plus.sandbox?.paidUntil)
    return plus.sandbox.status === 'ending'
      ? 'Vigro Plus · Renewal off'
      : plus.sandbox.status === 'overdue'
        ? 'Vigro Plus · Renewal failed'
        : 'Vigro Plus · Monthly'
  return plus.has ? 'Vigro Plus, free trial' : 'Vigro Free'
}

export function Membership({ page }: { page: string }) {
  const { plus, online, refreshPlus, simulate, now } = useApp()
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const navigate = useNavigate()
  const { sandbox, until } = plus
  const status = sandbox?.status
  const trial = plus.has && !sandbox?.paidUntil
  const canPay = sandbox && !plus.has && status !== 'pending'
  const canCancel = status === 'active' || status === 'overdue'
  const checkout = page === 'checkout'
  const cancel = page === 'cancel'
  if ((checkout && !canPay) || (cancel && !canCancel)) return <Navigate to="/plus/manage" replace />
  const action = async (type: SandboxAction | 'refresh') => {
    setBusy(true)
    setMessage('')
    try {
      if (type === 'refresh') {
        setMessage((await refreshPlus()) ? 'Membership updated.' : 'Could not check your plan. Try again when connected.')
      } else if (sandbox) {
        const problem = await simulate(type, sandbox.revision, accepted)
        if (problem) setMessage(problem)
        else if (checkout || cancel) void navigate('/plus/manage', { replace: true })
      }
    } catch {
      setMessage('Could not save the update. Refresh your membership before trying again.')
    } finally {
      setBusy(false)
    }
  }
  const button = (type: SandboxAction | 'refresh', label: string, primary = false) => (
    <button
      className={primary ? 'btn primary big' : 'btn'}
      type="button"
      disabled={busy || !online || (type === 'checkout' && !accepted)}
      onClick={() => void action(type)}
    >
      {label}
    </button>
  )
  const title = checkout ? 'Monthly checkout' : cancel ? 'Cancel renewal?' : 'Membership'
  return (
    <Page title={title} back={checkout || cancel ? '/plus/manage' : '/settings#plus'} noSettings>
      <div className="upsell membership">
        <div className="plushero">
          <img src={trial || sandbox?.paidUntil ? '/art/plus/rest.webp' : '/art/plus/lift.webp'} alt="" width="840" height="1050" />
          <img className="plusword" src="/vigro/plus.svg" alt="Vigro Plus" width="650" height="79" />
        </div>
        {sandbox && <p className="over">Local test · No real charges</p>}
        {!online && <p role="status">You’re offline. Keep logging workouts. Reconnect to update your plan.</p>}
        {checkout ? (
          <>
            <p className="cost">
              <strong>{PRICE}</strong> / month
            </p>
            <p>First payment today. Renews monthly until canceled. Estimated next payment on {exactDate(nextMonth(now))}.</p>
            <p className="muted">Cancel renewal in Settings → Membership before your next payment. You keep access for the paid period.</p>
            <Check label={`I agree to pay ${PRICE} today and every month until I cancel.`} checked={accepted} onChange={setAccepted} />
            {button('checkout', 'Simulate subscription', true)}
            <Link className="btn quiet" to="/plus/manage" replace>
              Stay on Free
            </Link>
          </>
        ) : cancel ? (
          <>
            <p>Turn off monthly renewal and keep Plus until {until && exactDate(until)}. After that, your plan returns to Free.</p>
            <p className="muted">Your saved workouts, personal records and food log stay yours.</p>
            {button('cancel', 'Confirm cancellation', true)}
            <Link className="btn quiet" to="/plus/manage" replace>
              Keep my subscription
            </Link>
          </>
        ) : (
          <>
            <div className="plan-summary" aria-live="polite">
              <h2>{planName(plus)}</h2>
              {trial && until && (
                <>
                  <p>Trial ends {exactDate(until)}. You’ll return to Free automatically. No payment is scheduled.</p>
                  <progress
                    max={14}
                    value={Math.max(0, Math.min(14, (Date.parse(until) - now) / 86400000))}
                    aria-label="Trial days remaining"
                  />
                </>
              )}
              {status === 'pending' && <p>Payment pending. Your plan stays Free until confirmation. Please don’t pay again.</p>}
              {status === 'declined' && <p>Payment declined. You are still on Free.</p>}
              {status === 'active' && until && (
                <p>
                  Next payment of {PRICE} on {exactDate(until)}.
                </p>
              )}
              {status === 'ending' && until && <p>No further payments. Plus ends {exactDate(until)}.</p>}
              {status === 'overdue' && until && <p>Update your payment before {exactDate(until)} to keep Plus.</p>}
              {!plus.has && status !== 'pending' && status !== 'declined' && until && (
                <p>
                  {status === 'expired' ? 'Your membership ended.' : 'Your free trial has ended.'} Your workouts, records and food log are
                  still here.
                </p>
              )}
            </div>
            {status === 'pending' && (
              <>
                {button('approve', 'Simulate confirmation', true)}
                {button('decline', 'Simulate decline')}
              </>
            )}
            {canPay && (
              <Link className="btn primary big" to="/plus/checkout">
                Subscribe for {PRICE}/month
              </Link>
            )}
            {status === 'overdue' && button('recover', 'Simulate payment update', true)}
            {plus.has && (
              <Link className="btn primary big" to="/workload">
                See muscle workload
              </Link>
            )}
            {!until && (
              <Link className="btn primary big" to="/plus">
                Explore Vigro Plus
              </Link>
            )}
            {!sandbox && !plus.has && until && <p>Monthly subscriptions aren’t available yet.</p>}
            <Link className="btn quiet" to="/plus/compare">
              Compare plans
            </Link>
            {canCancel && (
              <Link className="btn" to="/plus/cancel">
                Cancel renewal
              </Link>
            )}
            {button('refresh', 'Refresh membership')}
            {sandbox && trial && button('end-trial', 'End test trial')}
            {status === 'active' && (
              <>
                {button('renew', 'Simulate monthly renewal')}
                {button('miss', 'Simulate failed renewal')}
              </>
            )}
            {(status === 'ending' || status === 'overdue') && button('expire', 'Simulate period end')}
            <p className="muted small">Sign in with the same account on another device to restore your plan.</p>
          </>
        )}
        {message && <p role="status">{message}</p>}
        <Link className="btn quiet" to="/settings#plus">
          Back to settings
        </Link>
      </div>
    </Page>
  )
}
