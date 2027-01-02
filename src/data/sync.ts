import { call, type Fetcher } from '../lib/api.ts'
import type { LocalDb } from './db.ts'
import { SYNC_TABLES, type Local, type Muscle, type MuscleGroup, type SyncTable } from './types.ts'

type AnyRow = Record<string, unknown> & {
  id: string
  version: number
  last_mutation: string | null
  updated_at: string
  _state: string
  _sent: string[]
}

export type SyncOutcome = 'ok' | 'offline' | 'signed-out' | 'failed'

/** The most rows the server takes in one request. */
const BATCH = 100
const OVERLAP_MS = 5000

class SyncStop extends Error {
  outcome: SyncOutcome
  constructor(outcome: SyncOutcome, message: string) {
    super(message)
    this.outcome = outcome
  }
}

const EXPLAIN: Record<string, string> = {
  missing: 'It points to something that no longer exists on the server.',
  range: 'A value is outside the allowed range.',
  forbidden: 'This account is not allowed to change it.',
  'too-large': 'It is too large to store.',
}

function payload(row: AnyRow) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    if (!k.startsWith('_') && k !== 'created_at' && k !== 'updated_at') out[k] = v
  }
  return out
}

/** Two devices that planned the same week offline wrote the same thing, which is no conflict. */
function sameContent(a: AnyRow, b: AnyRow): boolean {
  const norm = (v: unknown): unknown =>
    typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)
      ? Date.parse(v)
      : v && typeof v === 'object' && !Array.isArray(v)
        ? Object.entries(v).sort()
        : v
  return Object.keys(payload(a)).every(
    (k) => k === 'last_mutation' || k === 'version' || JSON.stringify(norm(a[k])) === JSON.stringify(norm(b[k])),
  )
}

export class SyncEngine {
  private running: Promise<SyncOutcome> | null = null
  private again = false
  private db: LocalDb
  private fetcher: Fetcher | undefined
  constructor(db: LocalDb, fetcher?: Fetcher) {
    this.db = db
    this.fetcher = fetcher
  }

  /** Runs one sync at a time. A call during a run schedules exactly one follow-up. */
  run(): Promise<SyncOutcome> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.locked(async () => {
      let outcome: SyncOutcome
      do {
        this.again = false
        outcome = await this.once()
      } while (this.again && outcome === 'ok')
      return outcome
    }).finally(() => {
      this.running = null
    })
    return this.running
  }

  private locked(fn: () => Promise<SyncOutcome>): Promise<SyncOutcome> {
    // Two tabs share one database, so only one of them may push at a time.
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
    return locks ? locks.request(`sync-${this.db.name}`, fn) : fn()
  }

  private async once(): Promise<SyncOutcome> {
    try {
      // Everything that waits is listed at one moment. A plan that is saved during the run goes whole with the next one,
      // instead of its days arriving before the plan they belong to.
      const waiting = await this.db.transaction('r', this.db.tables, () =>
        Promise.all(SYNC_TABLES.map(async (t) => [t, await this.table(t).where('_state').equals('pending').toArray()] as const)),
      )
      for (const [t, rows] of waiting) await this.push(t, rows)
      await this.pullMuscles()
      await this.pull()
      await this.db.meta.put({ key: 'lastSync', value: Date.now() })
      return 'ok'
    } catch (e) {
      if (e instanceof SyncStop) return e.outcome
      console.warn('Sync stopped:', e instanceof Error ? e.message : 'unknown error')
      return 'failed'
    }
  }

  private table(t: SyncTable) {
    return this.db.table<AnyRow, string>(t)
  }

  /** Returns the answer, or the code of a refusal that belongs to the rows. Anything else ends the run. */
  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ data: T } | { refused: string }> {
    // The server compares this account with the cookie, so nobody else's sign-in ever gets these rows.
    const r = await call<T>(method, path, { account: this.db.userId, body, fetcher: this.fetcher })
    if (r.ok) return { data: r.data }
    if (r.status === 0) throw new SyncStop('offline', r.code)
    if (r.status === 401) throw new SyncStop('signed-out', r.code)
    if (r.status === 413 || r.status === 422) return { refused: r.code }
    throw new SyncStop('failed', r.code)
  }

  private async push(t: SyncTable, pending: AnyRow[]) {
    if (!pending.length) return
    // Remember what is about to be sent before sending it, in case the reply never arrives.
    await this.db.transaction('rw', this.table(t), async () => {
      for (const row of pending) {
        await this.table(t)
          .where('id')
          .equals(row.id)
          .modify((r) => {
            if (row.last_mutation && !r._sent.includes(row.last_mutation)) r._sent = [...r._sent.slice(-9), row.last_mutation]
          })
      }
    })
    for (let i = 0; i < pending.length; i += BATCH) await this.send(t, pending.slice(i, i + BATCH))
  }

  /** The server stores all of these rows or none. Halving finds the one that it refuses. */
  private async send(t: SyncTable, rows: AnyRow[]): Promise<void> {
    const r = await this.request<{ stored: AnyRow[]; server: AnyRow[] }>('POST', `/sync/push/${t}`, { rows: rows.map(payload) })
    if ('refused' in r) {
      if (rows.length === 1) return this.reject(t, rows[0]!, r.refused)
      const half = Math.ceil(rows.length / 2)
      await this.send(t, rows.slice(0, half))
      return this.send(t, rows.slice(half))
    }
    const stored = new Map(r.data.stored.map((x) => [x.id, x]))
    const server = new Map(r.data.server.map((x) => [x.id, x]))
    for (const row of rows) {
      const hit = stored.get(row.id)
      if (hit) await this.accept(t, row, hit)
      else await this.reconcile(t, row, server.get(row.id))
    }
  }

  /** Marks a row as synced unless it was edited again while the request was in flight. */
  private async accept(t: SyncTable, sent: AnyRow, server: Pick<AnyRow, 'version' | 'updated_at'>) {
    await this.table(t)
      .where('id')
      .equals(sent.id)
      .modify((r) => {
        r.version = server.version
        if (r.last_mutation === sent.last_mutation) {
          r.updated_at = server.updated_at
          r._state = 'synced'
          r._sent = []
          delete r._error
        }
      })
  }

  private async reject(t: SyncTable, row: AnyRow, code: string) {
    await this.table(t).update(row.id, { _state: 'error', _error: EXPLAIN[code] ?? 'The server refused this record.' })
  }

  /** The version did not match. Either our own earlier write arrived, or another device changed the row. */
  private async reconcile(t: SyncTable, row: AnyRow, server: AnyRow | undefined): Promise<void> {
    if (!server) {
      if (row.version === 0) return this.reject(t, row, 'refused')
      // The row is gone from the server: send it again as new.
      await this.table(t).update(row.id, { version: 0 })
      return this.send(t, [{ ...row, version: 0 }])
    }
    const local = await this.table(t).get(row.id)
    if (server.last_mutation && server.last_mutation === row.last_mutation) return this.accept(t, row, server)
    if (server.last_mutation && local?._sent.includes(server.last_mutation)) {
      await this.table(t).update(row.id, { version: server.version })
      return this.send(t, [{ ...row, version: server.version }])
    }
    if (local && sameContent(local, server)) return this.accept(t, local, server)
    await this.table(t).update(row.id, { _state: 'conflict', _server: server })
  }

  private async pullMuscles() {
    const last = (await this.db.meta.get('catalogAt'))?.value as number | undefined
    if (last && Date.now() - last < 86_400_000) return
    const r = await this.request<{ muscles: Muscle[]; muscle_groups: MuscleGroup[] }>('GET', '/muscles')
    if ('refused' in r) throw new Error(r.refused)
    await this.db.transaction('rw', this.db.muscles, this.db.muscle_groups, this.db.meta, async () => {
      await this.db.muscles.clear()
      await this.db.muscles.bulkPut(r.data.muscles)
      await this.db.muscle_groups.clear()
      await this.db.muscle_groups.bulkPut(r.data.muscle_groups)
      await this.db.meta.put({ key: 'catalogAt', value: Date.now() })
    })
  }

  /** Fetches what changed in every table with one request, and asks again only for tables with more. */
  private async pull() {
    type Cursor = [at: string, id: string]
    let cursors: Partial<Record<SyncTable, Cursor>> = {}
    for (const t of SYNC_TABLES) {
      const at = (await this.db.meta.get(`cursor:${t}`))?.value as string | undefined
      // Re-read a few seconds, in case two writes landed out of order.
      cursors[t] = [at ? new Date(new Date(at).getTime() - OVERLAP_MS).toISOString() : '1970-01-01T00:00:00.000Z', '']
    }
    while (Object.keys(cursors).length) {
      const r = await this.request<{ tables: Record<SyncTable, { rows: AnyRow[]; more: boolean }> }>('POST', '/sync/pull', { cursors })
      if ('refused' in r) throw new Error(r.refused)
      cursors = {}
      for (const t of SYNC_TABLES) {
        const page = r.data.tables[t]
        const last = page?.rows.at(-1)
        if (!last) continue
        await this.db.transaction('rw', this.table(t), this.db.meta, async () => {
          for (const server of page.rows) await this.merge(t, server)
          await this.db.meta.put({ key: `cursor:${t}`, value: last.updated_at })
        })
        if (page.more) cursors[t] = [last.updated_at, last.id]
      }
    }
  }

  private async merge(t: SyncTable, server: AnyRow) {
    const local = await this.table(t).get(server.id)
    if (!local || local._state === 'synced') {
      if (!local || server.version > local.version) await this.table(t).put({ ...server, _state: 'synced', _sent: [] })
      return
    }
    // Local edits are waiting. Our own echo is fine; anything newer from elsewhere is a conflict.
    if (server.version > local.version && !(server.last_mutation && local._sent.includes(server.last_mutation))) {
      if (sameContent(local, server)) return this.accept(t, local, server)
      await this.table(t).update(server.id, { _state: 'conflict', _server: server })
    }
  }

  /** The person chose a side. Nothing is ever resolved silently. */
  async resolve(t: SyncTable, id: string, keep: 'mine' | 'server') {
    const row = await this.table(t).get(id)
    const server = row?._server as AnyRow | undefined
    if (!row || !server) return
    if (keep === 'server') await this.table(t).put({ ...server, _state: 'synced', _sent: [] })
    else {
      const mine: AnyRow = { ...row, version: server.version, _state: 'pending', last_mutation: crypto.randomUUID() }
      delete mine._server
      await this.table(t).put(mine)
    }
  }

  async retryErrors() {
    for (const t of SYNC_TABLES)
      await this.table(t)
        .where('_state')
        .equals('error')
        .modify((r) => {
          r._state = 'pending'
          delete r._error
        })
  }
}

export interface SyncCounts {
  pending: number
  error: number
  conflict: number
}
export async function countUnsynced(db: LocalDb): Promise<SyncCounts> {
  const counts: SyncCounts = { pending: 0, error: 0, conflict: 0 }
  for (const t of SYNC_TABLES)
    for (const state of ['pending', 'error', 'conflict'] as const) counts[state] += await db.table(t).where('_state').equals(state).count()
  return counts
}

export type Problem = { table: SyncTable; row: Local<SyncTable> }
export async function listProblems(db: LocalDb): Promise<Problem[]> {
  const out: Problem[] = []
  for (const t of SYNC_TABLES)
    for (const row of await db.table(t).where('_state').anyOf('error', 'conflict').toArray()) out.push({ table: t, row })
  return out
}
