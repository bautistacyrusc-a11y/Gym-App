import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { signInProblem, signInUrl } from '../lib/api.ts'

export function Plain({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="plain">
      <p className="lockup">
        <span className="sr-only">Vigro</span>
      </p>
      <h1>{title}</h1>
      {children}
    </main>
  )
}

/** Leaves the app for Google's own page, so no password is ever typed or stored here. */
export function GoogleButton({ back, as, children = 'Continue with Google' }: { back?: string; as?: string; children?: ReactNode }) {
  return (
    <a className="btn primary big" href={signInUrl(back, as)}>
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
        <path fill="#4285f4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8a10.1 10.1 0 0 1-4.4 6.6v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.1z" />
        <path fill="#34a853" d="M24 46c5.9 0 10.9-2 14.5-5.4l-7.1-5.5a13.2 13.2 0 0 1-19.6-6.9H4.5v5.7A22 22 0 0 0 24 46z" />
        <path fill="#fbbc05" d="M11.8 28.2a13.2 13.2 0 0 1 0-8.4v-5.7H4.5a22 22 0 0 0 0 19.8z" />
        <path fill="#ea4335" d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3A22 22 0 0 0 4.5 14.1l7.3 5.7A13.1 13.1 0 0 1 24 10.8z" />
      </svg>
      {children}
    </a>
  )
}

/** What someone agrees to by signing in. */
export const Agree = () => (
  <p className="small agree">
    By continuing you agree to the <Link to="/terms">terms</Link> and the <Link to="/privacy">privacy policy</Link>.
  </p>
)

export function AuthScreen() {
  return (
    <main className="vigro-entry">
      <div className="vigro-entry-art" aria-hidden="true" />
      <section aria-labelledby="vigro-title">
        <h1 id="vigro-title">
          <img src="/vigro/vigro-dark.svg" width="406" height="79" alt="Vigro" />
          <span className="sr-only">Sign in</span>
        </h1>
        <p>Your training log and 3D muscle atlas.</p>
        {signInProblem && (
          <p className="note alert" role="alert">
            {signInProblem}
          </p>
        )}
        <GoogleButton />
        <p className="vigro-privacy">Your first sign-in creates a private log linked to your Google email.</p>
        <Agree />
      </section>
    </main>
  )
}
