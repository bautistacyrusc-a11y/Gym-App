import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'
import type { LocalDb } from './db.ts'
import { SYNC_TABLES, type Local, type SyncTable } from './types.ts'

type Client = SupabaseClient<Database>
type AnyRow = Record<string, unknown> & {
  id: string
  version: number
  last_mutation: string | null
  updated_at: string
  _state: string
  _sent: string[]
}

export type SyncOutcome = 'ok' | 'offline' | 'signed-out' | 'failed'

const PAGE = 1000
const OVERLAP_MS = 5000

class SyncStop extends Error {
  outcome: SyncOutcome
  constructor(outcome: SyncOutcome, message: string) {
    super(message)
    this.outcome = outcome
  }
}

interface PgError {
  code?: string
  message: string
}

/** Throws when the whole run should stop. Returns for errors that belong to one row. */
function stopIfGlobal(error: PgError, status: number) {
  if (status === 0 || /failed to fetch|networkerror|load failed|fetch failed/i.test(error.message))
    throw new SyncStop('offline', error.message)
  if (status === 401 || error.code === 'PGRST301' || error.code === 'PGRST303') throw new SyncStop('signed-out', error.message)
  if (status === 429 || status >= 500) throw new SyncStop('failed', error.message)
}

const EXPLAIN: Record<string, string> = {
  '23503': 'It points to something that no longer exists on the server.',
  '23514': 'A value is outside the allowed range.',
  '42501': 'This account is not allowed to change it.',
}

function payload(row: AnyRow) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    if (!k.startsWith('_') && k !== 'version' && k !== 'created_at' && k !== 'updated_at') out[k] = v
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
  return Object.keys(payload(a)).every((k) => k === 'last_mutation' || JSON.stringify(norm(a[k])) === JSON.stringify(norm(b[k])))
}

export class SyncEngine {
  private running: Promise<SyncOutcome> | null = null
  private again = false
  private db: LocalDb
  private client: Client
  constructor(db: LocalDb, client: Client) {
    this.db = db
    this.client = client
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
      const { data } = await this.client.auth.getSession()
      if (!data.session) return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'signed-out'
      // A cached session for someone else must never receive this account's rows.
      if (data.session.user.id !== this.db.userId) return 'signed-out'
      for (const t of SYNC_TABLES) await this.push(t)
      await this.pullCatalog()
      for (const t of SYNC_TABLES) await this.pull(t)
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
  // The table name is a runtime value, so the typed builder cannot narrow it. Row types are
  // enforced where rows are created (repo.ts) and again by the database.
  private remote(t: SyncTable) {
    return this.client.from(t as 'sets')
  }

  private async push(t: SyncTable) {
    const pending = await this.table(t).where('_state').equals('pending').toArray()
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
    const inserts = pending.filter((r) => r.version === 0)
    for (let i = 0; i < inserts.length; i += 100) {
      const batch = inserts.slice(i, i + 100)
      const { data, error, status } = await this.remote(t)
        .insert(batch.map(payload) as never)
        .select('id, version, updated_at')
      if (error) {
        stopIfGlobal(error, status)
        for (const row of batch) await this.insertOne(t, row)
      } else {
        const versions = new Map((data as unknown as AnyRow[]).map((d) => [d.id, d]))
        for (const row of batch) await this.accept(t, row, versions.get(row.id)!)
      }
    }
    for (const row of pending) if (row.version > 0) await this.updateOne(t, row)
  }

  private async insertOne(t: SyncTable, row: AnyRow): Promise<void> {
    const { data, error, status } = await this.remote(t)
      .insert(payload(row) as never)
      .select('id, version, updated_at')
      .single()
    if (!error) return this.accept(t, row, data as unknown as AnyRow)
    stopIfGlobal(error, status)
    if (error.code === '23505') return this.reconcile(t, row)
    await this.reject(t, row, error)
  }

  private async updateOne(t: SyncTable, row: AnyRow): Promise<void> {
    const { data, error, status } = await this.remote(t)
      .update(payload(row) as never)
      .eq('id', row.id)
      .eq('version', row.version)
      .select('id, version, updated_at')
    if (error) {
      stopIfGlobal(error, status)
      return this.reject(t, row, error)
    }
    const hit = (data as unknown as AnyRow[])[0]
    if (hit) return this.accept(t, row, hit)
    await this.reconcile(t, row)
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

  private async reject(t: SyncTable, row: AnyRow, error: PgError) {
    await this.table(t).update(row.id, { _state: 'error', _error: EXPLAIN[error.code ?? ''] ?? error.message })
  }

  /** The version did not match. Either our own earlier write arrived, or another device changed the row. */
  private async reconcile(t: SyncTable, row: AnyRow): Promise<void> {
    const { data, error, status } = await this.remote(t).select('*').eq('id', row.id).maybeSingle()
    if (error) {
      stopIfGlobal(error, status)
      return this.reject(t, row, error)
    }
    const server = data as unknown as AnyRow | null
    if (!server) {
      if (row.version === 0) return this.reject(t, row, { message: 'The server refused this record.' })
      // The row is gone from the server: send it again as new.
      await this.table(t).update(row.id, { version: 0 })
      return this.insertOne(t, { ...row, version: 0 })
    }
    const local = await this.table(t).get(row.id)
    if (server.last_mutation && server.last_mutation === row.last_mutation) return this.accept(t, row, server)
    if (server.last_mutation && local?._sent.includes(server.last_mutation)) {
      await this.table(t).update(row.id, { version: server.version })
      return this.updateOne(t, { ...row, version: server.version })
    }
    if (local && sameContent(local, server)) return this.accept(t, local, server)
    await this.table(t).update(row.id, { _state: 'conflict', _server: server })
  }

  private async pullCatalog() {
    const last = (await this.db.meta.get('catalogAt'))?.value as number | undefined
    if (last && Date.now() - last < 86_400_000) return
    const [muscles, groups] = await Promise.all([this.client.from('muscles').select('*'), this.client.from('muscle_groups').select('*')])
    for (const r of [muscles, groups]) if (r.error) stopIfGlobal(r.error, r.status)
    if (!muscles.data?.length || !groups.data) return
    await this.db.transaction('rw', this.db.muscles, this.db.muscle_groups, this.db.meta, async () => {
      await this.db.muscles.clear()
      await this.db.muscles.bulkPut(muscles.data)
      await this.db.muscle_groups.clear()
      await this.db.muscle_groups.bulkPut(groups.data)
      await this.db.meta.put({ key: 'catalogAt', value: Date.now() })
    })
  }

  private async pull(t: SyncTable) {
    const key = `cursor:${t}`
    const cursor = (await this.db.meta.get(key))?.value as string | undefined
    // Re-read a few seconds, because rows commit in a different order from their timestamps.
    const since = cursor ? new Date(new Date(cursor).getTime() - OVERLAP_MS).toISOString() : '1970-01-01T00:00:00Z'
    let latest = cursor
    for (let from = 0; ; from += PAGE) {
      const { data, error, status } = await this.remote(t)
        .select('*')
        .gte('updated_at', since)
        .order('updated_at')
        .order('id')
        .range(from, from + PAGE - 1)
      if (error) {
        stopIfGlobal(error, status)
        throw new Error(error.message)
      }
      const rows = data as unknown as AnyRow[]
      await this.db.transaction('rw', this.table(t), async () => {
        for (const server of rows) await this.merge(t, server)
      })
      latest = rows.at(-1)?.updated_at ?? latest
      if (rows.length < PAGE) break
    }
    if (latest) await this.db.meta.put({ key, value: latest })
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
