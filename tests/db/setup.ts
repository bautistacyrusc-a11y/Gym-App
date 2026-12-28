import { randomUUID } from 'node:crypto'
import { TABLES } from '../../worker/tables.ts'
import type { Fetcher } from '../../src/lib/api.ts'

// These tests write and delete accounts, so the address is fixed to this computer.
export const APP = 'http://localhost:4173'
export const GOOGLE = 'http://127.0.0.1:4174'

export interface User {
  id: string
  email: string
  cookie: string
  fetcher: Fetcher
}
export type Row = Record<string, unknown>

const cookies = (r: Response) => r.headers.getSetCookie().map((c) => c.split(';')[0]!)
export async function start(query = '') {
  const r = await fetch(`${APP}/api/auth/google${query}`, { redirect: 'manual' })
  return { to: new URL(r.headers.get('location')!, APP), cookie: cookies(r).join('; '), raw: r.headers.getSetCookie() }
}
export async function token(flow: URL, email: string, claims: object = {}) {
  const q = new URLSearchParams(flow.searchParams)
  q.set('email', email)
  q.set('claims', JSON.stringify(claims))
  return (await fetch(`${GOOGLE}/token?${q}`)).text()
}
/** What the browser sends when Google answers. */
export async function answer(cookie: string, form: Record<string, string>) {
  const r = await fetch(`${APP}/api/auth/callback`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie, origin: 'https://accounts.google.com' },
    body: new URLSearchParams(form),
  })
  return { to: r.headers.get('location'), session: cookies(r).find((c) => /^__Host-session=./.test(c)), raw: r.headers.getSetCookie() }
}
export async function signIn(email: string): Promise<User> {
  const flow = await start()
  const r = await answer(flow.cookie, { state: flow.to.searchParams.get('state')!, id_token: await token(flow.to, email) })
  if (!r.session) throw new Error(`no session: ${r.to}`)
  const cookie = r.session
  const fetcher: Fetcher = (path, init) =>
    fetch(APP + path, { ...init, headers: { origin: APP, cookie, ...(init?.headers as Record<string, string>) } })
  const me = (await (await fetcher('/api/me')).json()) as { id: string }
  return { id: me.id, email, cookie, fetcher }
}
export const newUser = () => signIn(`db-${randomUUID()}@example.com`)

export async function send(user: User, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await user.fetcher(`/api${path}`, {
    method,
    headers: { 'x-account': user.id, ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json()) as Row & { stored: Row[]; server: Row[]; error?: string } }
}
export const push = (user: User, table: string, ...rows: Row[]) =>
  send(user, 'POST', `/sync/push/${table}`, { rows: rows.map((r) => ({ user_id: user.id, version: 0, ...r })) })
/** Everything the account can read in one table. */
export async function readAll(user: User, table: string): Promise<Row[]> {
  const out: Row[] = []
  let cursor = ['', '']
  for (;;) {
    const r = await send(user, 'POST', '/sync/pull', { cursors: { [table]: cursor } })
    const page = (r.body.tables as Record<string, { rows: Row[]; more: boolean }>)[table]!
    out.push(...page.rows)
    if (!page.more) return out
    const last = page.rows.at(-1)!
    cursor = [last.updated_at as string, last.id as string]
  }
}
export const own = async (user: User, table: string) => (await readAll(user, table)).filter((r) => r.user_id === user.id)
export { TABLES }
