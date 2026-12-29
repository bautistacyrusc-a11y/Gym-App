/** Creates the tables and loads the shared catalog, so a deploy needs no separate database step. */
import schema from '../migrations/0001_schema.sql'
import mainGoal from '../migrations/0002_main_goal.sql'
import modelAndLoads from '../migrations/0003_model_and_loads.sql'
import food from '../migrations/0004_food.sql'
import community from '../migrations/0005_community.sql'
import tags from '../migrations/0006_tags.sql'
import pause from '../migrations/0007_pause.sql'
import plus from '../migrations/0008_plus.sql'
import catalog from './catalog.json'
import { TABLES } from './tables.ts'

/** Append new files here. Never edit one that has been deployed. */
const MIGRATIONS: [string, string][] = [
  ['0001_schema.sql', schema],
  ['0002_main_goal.sql', mainGoal],
  ['0003_model_and_loads.sql', modelAndLoads],
  ['0004_food.sql', food],
  ['0005_community.sql', community],
  ['0006_tags.sql', tags],
  ['0007_pause.sql', pause],
  ['0008_plus.sql', plus],
]
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"

let done: Promise<void> | null = null
export function ready(db: D1Database): Promise<void> {
  done ??= setUp(db).catch((e) => {
    done = null
    throw e
  })
  return done
}

async function setUp(db: D1Database) {
  // The same table that `wrangler d1 migrations` uses.
  await db
    .prepare(
      'create table if not exists d1_migrations (id integer primary key autoincrement, name text unique, applied_at timestamp default current_timestamp not null)',
    )
    .run()
  for (const [name, sql] of MIGRATIONS) {
    const applied = () => db.prepare('select 1 from d1_migrations where name = ?').bind(name).first()
    if (await applied()) continue
    // A statement ends at a semicolon in front of a blank line, a comment or the next "create".
    const statements = sql.split(/;\s*\n(?=\s*(?:--|create|$))/).filter((s) => /^\s*[a-z]/m.test(s))
    try {
      // One batch is one transaction: either the whole file is applied or nothing.
      await db.batch([...statements.map((s) => db.prepare(s)), db.prepare('insert into d1_migrations (name) values (?)').bind(name)])
    } catch (e) {
      // Another copy of the Worker may have been first.
      if (!(await applied())) throw e
    }
  }
  const version = await db.prepare("select value from app_meta where key = 'catalog'").first<string>('value')
  if (version !== catalog.version) await loadCatalog(db)
}

async function loadCatalog(db: D1Database) {
  const tables = Object.entries(catalog.tables as Record<string, Record<string, unknown>[]>)
  await db.batch([
    ...tables.map(([table, rows]) => {
      const columns = Object.keys(rows[0]!)
      const rest = columns.filter((c) => c !== 'id')
      const list = new Set(table === 'muscles' ? ['sides'] : TABLES[table]?.json)
      const synced = table in TABLES
      return db
        .prepare(
          `insert into ${table} (${columns.join(', ')})
           select ${columns.map((c) => `j.value ${list.has(c) ? '->' : '->>'} '${c}'`).join(', ')} from json_each(?1) j where true
           on conflict (id) do update set ${rest.map((c) => `${c} = excluded.${c}`).join(', ')}
           ${synced ? `, version = ${table}.version + 1, updated_at = ${NOW}` : ''}
           where (${rest.map((c) => `${table}.${c}`).join(', ')}) is not (${rest.map((c) => `excluded.${c}`).join(', ')})
           ${synced ? `and ${table}.user_id is null` : ''}`,
        )
        .bind(JSON.stringify(rows))
    }),
    db
      .prepare("insert into app_meta (key, value) values ('catalog', ?) on conflict (key) do update set value = excluded.value")
      .bind(catalog.version),
  ])
}
