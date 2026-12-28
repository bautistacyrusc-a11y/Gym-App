/** Row sync. Every statement is limited to the signed-in account; the schema checks the rest. */
import { HttpError } from './env.ts'
import { TABLES, type Table } from './tables.ts'

type Row = Record<string, unknown>
const PAGE = 500
const MAX_ROWS = 100
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"
/** Set by the server alone. */
const RESERVED = new Set(['id', 'user_id', 'version', 'created_at', 'updated_at'])

function decode(table: Table, row: Row): Row {
  for (const c of table.bools ?? []) if (row[c] !== null) row[c] = row[c] === 1
  for (const c of table.json ?? []) row[c] = JSON.parse(row[c] as string)
  return row
}

export type Cursor = [at: string, id: string]
/** Everything that changed after each cursor, oldest first. */
export async function pull(db: D1Database, userId: string, body: unknown) {
  const cursors = (body as { cursors?: Record<string, Cursor> } | null)?.cursors
  if (!cursors || typeof cursors !== 'object') throw new HttpError(400, 'bad-request')
  const wanted = Object.entries(cursors)
  for (const [name, c] of wanted)
    if (!Object.hasOwn(TABLES, name) || !Array.isArray(c) || typeof c[0] !== 'string' || typeof c[1] !== 'string')
      throw new HttpError(400, 'bad-request')
  if (!wanted.length) return { tables: {} }
  const results = await db.batch<Row>(
    wanted.map(([name, [at, id]]) =>
      db
        .prepare(
          `select * from ${name} where ((user_id = ?1 and updated_at >= ?2) ${TABLES[name]!.shared ? 'or (user_id is null and updated_at >= ?2)' : ''})
           and (updated_at > ?2 or id > ?3) order by updated_at, id limit ${PAGE}`,
        )
        .bind(userId, at, id),
    ),
  )
  const tables: Record<string, { rows: Row[]; more: boolean }> = {}
  wanted.forEach(([name], i) => {
    const rows = results[i]!.results
    tables[name] = { rows: rows.map((r) => decode(TABLES[name]!, r)), more: rows.length === PAGE }
  })
  return { tables }
}

/**
 * Stores rows of one table. Version 0 means new; otherwise the version must still match.
 * All rows are stored or, when one is refused, none: the app then sends smaller parts to find it.
 */
export async function push(db: D1Database, userId: string, name: string, body: unknown) {
  if (!Object.hasOwn(TABLES, name)) throw new HttpError(404, 'not-found')
  const table = TABLES[name]!
  const rows = (body as { rows?: Row[] } | null)?.rows
  if (!Array.isArray(rows) || !rows.length || !rows.every((r) => r && typeof r === 'object' && typeof r.id === 'string'))
    throw new HttpError(400, 'bad-request')
  if (rows.length > MAX_ROWS) throw new HttpError(413, 'too-many')
  if (rows.some((r) => r.user_id !== userId)) throw new HttpError(422, 'forbidden')
  const keys = Object.keys(rows[0]!).sort().join()
  if (rows.some((r) => Object.keys(r).sort().join() !== keys)) throw new HttpError(422, 'mixed')
  // Names come from the fixed list, never from the request, so they are safe inside the statement.
  const columns = table.columns.filter((c) => !RESERVED.has(c) && Object.hasOwn(rows[0]!, c))
  const read = (c: string) => `j.value ${table.json?.includes(c) ? '->' : '->>'} '${c}'`

  const fresh = rows.filter((r) => !r.version)
  const known = rows.filter((r) => r.version)
  const statements: D1PreparedStatement[] = []
  if (fresh.length)
    statements.push(
      db
        .prepare(
          `insert into ${name} (id, user_id${columns.map((c) => `, ${c}`).join('')})
           select j.value ->> 'id', ?2${columns.map((c) => `, ${read(c)}`).join('')} from json_each(?1) j where true
           on conflict do nothing returning id, version, updated_at`,
        )
        .bind(JSON.stringify(fresh), userId),
    )
  if (known.length)
    statements.push(
      db
        .prepare(
          `update ${name} set ${columns.map((c) => `${c} = ${read(c)}, `).join('')} version = ${name}.version + 1, updated_at = ${NOW}
           from json_each(?1) j
           where ${name}.id = j.value ->> 'id' and ${name}.user_id = ?2 and ${name}.version = j.value ->> 'version'
           returning id, version, updated_at`,
        )
        .bind(JSON.stringify(known), userId),
    )
  let stored: Row[]
  try {
    stored = (await db.batch<Row>(statements)).flatMap((r) => r.results)
  } catch (e) {
    const message = e instanceof Error ? e.message : ''
    if (/FOREIGN KEY/i.test(message)) throw new HttpError(422, 'missing')
    if (/not allowed/i.test(message)) throw new HttpError(422, 'forbidden')
    if (/constraint|cannot store|datatype|too big|malformed/i.test(message)) throw new HttpError(422, 'range')
    throw e
  }
  // What was not stored exists in another version. The app compares the two.
  const ids = new Set(stored.map((r) => r.id))
  const left = rows.filter((r) => !ids.has(r.id)).map((r) => r.id)
  const server = left.length
    ? (
        await db
          .prepare(`select * from ${name} where user_id = ?1 and id in (select value from json_each(?2))`)
          .bind(userId, JSON.stringify(left))
          .all<Row>()
      ).results.map((r) => decode(table, r))
    : []
  return { stored, server }
}

export async function muscles(db: D1Database) {
  const [m, g] = await db.batch<Row>([db.prepare('select * from muscles'), db.prepare('select * from muscle_groups')])
  return { muscles: m!.results.map((r) => ({ ...r, sides: JSON.parse(r.sides as string) as string[] })), muscle_groups: g!.results }
}
