import { useState, type FormEvent, type ReactNode } from 'react'
import { useApp } from '../app-context.tsx'
import { linkError, supabase } from '../lib/supabase.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Fields.tsx'

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'The email or password is not right.',
  email_not_confirmed: 'Open the link in the confirmation email first, then sign in.',
  user_already_exists: 'There is already an account with this email. Sign in instead.',
  weak_password: 'Choose a longer or less common password.',
  same_password: 'Choose a password that differs from the old one.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  over_email_send_rate_limit: 'Too many emails were requested. Wait a few minutes and try again.',
}
export function authMessage(e: { code?: string; message: string; status?: number }): string {
  if (MESSAGES[e.code ?? '']) return MESSAGES[e.code ?? '']!
  if (!navigator.onLine || /fetch|network/i.test(e.message)) return 'The server cannot be reached. Check your connection and try again.'
  return e.message
}

function useSubmit(action: (form: FormData) => Promise<{ error: { code?: string; message: string } | null } | void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    action(form)
      .then((r) => r?.error && setError(authMessage(r.error)))
      .catch((x: Error) => setError(authMessage(x)))
      .finally(() => setBusy(false))
  }
  return { busy, error, onSubmit }
}

const text = (f: FormData, k: string) => String(f.get(k) ?? '')

export function Plain({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="plain">
      <p className="brand">Gym log</p>
      <h1>{title}</h1>
      {children}
    </main>
  )
}

export function AuthScreen() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [sent, setSent] = useState<string | null>(null)
  const { busy, error, onSubmit } = useSubmit(async (f) => {
    const email = text(f, 'email').trim()
    const password = text(f, 'password')
    if (mode === 'in') return supabase.auth.signInWithPassword({ email, password })
    if (mode === 'reset') {
      const r = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` })
      if (!r.error) setSent(`If ${email} has an account, a reset link is on its way.`)
      return r
    }
    const r = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
    if (!r.error && !r.data.session) setSent(`Open the link sent to ${email} to finish setting up your account.`)
    return r
  })
  const change = (m: typeof mode) => () => {
    setMode(m)
    setSent(null)
  }
  const title = { in: 'Sign in', up: 'Create an account', reset: 'Reset your password' }[mode]
  return (
    <Plain title={title}>
      {mode === 'in' && linkError && <p className="note alert">{linkError}. Ask for a new link.</p>}
      {sent ? (
        <p className="note" role="status">
          {sent}
        </p>
      ) : (
        <form className="form" onSubmit={onSubmit} key={mode}>
          <Field label="Email">
            <input name="email" type="email" autoComplete="username" required autoCapitalize="none" spellCheck={false} />
          </Field>
          {mode !== 'reset' && (
            <Field label="Password" hint={mode === 'up' ? 'At least 8 characters.' : undefined}>
              <input
                name="password"
                type="password"
                minLength={mode === 'up' ? 8 : undefined}
                autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                required
              />
            </Field>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="btn primary big" disabled={busy}>
            {busy ? 'One moment' : mode === 'reset' ? 'Send reset link' : title}
          </button>
        </form>
      )}
      <div className="btns">
        {mode !== 'in' && (
          <button type="button" className="btn quiet" onClick={change('in')}>
            Sign in
          </button>
        )}
        {mode !== 'up' && (
          <button type="button" className="btn quiet" onClick={change('up')}>
            Create an account
          </button>
        )}
        {mode === 'in' && (
          <button type="button" className="btn quiet" onClick={change('reset')}>
            Forgot password
          </button>
        )}
      </div>
    </Plain>
  )
}

export function NewPassword({ onDone }: { onDone: () => void }) {
  const { busy, error, onSubmit } = useSubmit(async (f) => {
    const r = await supabase.auth.updateUser({ password: text(f, 'password') })
    if (!r.error) {
      history.replaceState(history.state, '', '/')
      onDone()
    }
    return r
  })
  return (
    <Plain title="Choose a new password">
      <form className="form" onSubmit={onSubmit}>
        <Field label="New password" hint="At least 8 characters.">
          <input name="password" type="password" minLength={8} autoComplete="new-password" required />
        </Field>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary big" disabled={busy}>
          {busy ? 'One moment' : 'Save password'}
        </button>
      </form>
      <button type="button" className="btn quiet" onClick={onDone}>
        Keep the old password
      </button>
    </Plain>
  )
}

/** Confirms the password of the account already on this device. */
export function SignInDialog({
  onClose,
  onDone,
  title = 'Sign in again',
  action = 'Sign in',
  children,
}: {
  onClose: () => void
  onDone?: () => Promise<string | null>
  title?: string
  action?: string
  children?: ReactNode
}) {
  const { account, syncNow } = useApp()
  const { busy, error, onSubmit } = useSubmit(async (f) => {
    const r = await supabase.auth.signInWithPassword({ email: account.email, password: text(f, 'password') })
    if (r.error) return r
    if (onDone) {
      const problem = await onDone()
      if (problem) return { error: { message: problem } }
    } else void syncNow()
    onClose()
  })
  return (
    <Dialog title={title} onClose={onClose}>
      {children}
      <form className="form" onSubmit={onSubmit}>
        <Field label="Email">
          <input type="email" value={account.email} readOnly autoComplete="username" />
        </Field>
        <Field label="Password">
          <input name="password" type="password" autoComplete="current-password" required />
        </Field>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? 'One moment' : action}
        </button>
      </form>
    </Dialog>
  )
}
