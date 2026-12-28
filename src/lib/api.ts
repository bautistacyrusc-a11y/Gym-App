/** The app's own server. Requests carry the sign-in cookie, which scripts cannot read. */
export type Fetcher = (path: string, init?: RequestInit) => Promise<Response>

export type Reply<T> =
  | { ok: true; data: T }
  /** status 0 means that the server could not be reached. */
  | { ok: false; status: number; code: string }

export async function call<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  { account, body, fetcher = fetch }: { account?: string; body?: unknown; fetcher?: Fetcher } = {},
): Promise<Reply<T>> {
  let r: Response
  try {
    r = await fetcher(`/api${path}`, {
      method,
      headers: { ...(account && { 'x-account': account }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
  } catch {
    return { ok: false, status: 0, code: 'offline' }
  }
  const data = (await r.json().catch(() => null)) as (T & { error?: string }) | null
  // Something other than our server may answer, such as the login page of a hotel network.
  if (r.ok && data) return { ok: true, data }
  return { ok: false, status: r.ok ? 502 : r.status, code: data?.error ?? 'server' }
}

/** Address that starts a Google sign-in and comes back to the same place. */
export function signInUrl(back = '/', as?: string) {
  return `/api/auth/google?${new URLSearchParams({ back, ...(as && { as }) })}`
}

const PROBLEMS: Record<string, string> = {
  setup: 'Sign-in is not set up yet. The app still needs its Google client ID.',
  cancelled: 'Sign-in was cancelled.',
  expired: 'That sign-in took too long or was already used. Try again.',
  account: 'That was a different Google account. Choose the one this log belongs to.',
  failed: 'Google could not confirm the sign-in. Try again.',
}
/** Why the last sign-in failed. Read once at the start and then removed from the address. */
export const signInProblem: string | null = (() => {
  if (typeof location === 'undefined') return null
  const url = new URL(location.href)
  const code = url.searchParams.get('problem')
  if (!code) return null
  url.searchParams.delete('problem')
  history.replaceState(history.state, '', url)
  return PROBLEMS[code] ?? PROBLEMS.failed!
})()
