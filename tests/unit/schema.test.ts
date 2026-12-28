import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { SYNC_TABLES } from '../../src/data/types.ts'
import { TABLES } from '../../worker/tables.ts'

const db = new DatabaseSync(':memory:')
for (const file of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${file}`, 'utf8'))
const rows = readFileSync('src/data/rows.ts', 'utf8')

it.each(Object.keys(TABLES))('%s has the same columns in the schema, the Worker and the app', (name) => {
  const columns = (db.prepare(`select name from pragma_table_info('${name}')`).all() as { name: string }[]).map((c) => c.name)
  expect(TABLES[name]!.columns).toEqual(columns)
  const block = rows.match(new RegExp(`\\n  ${name}: \\{([^]*?)\\n  \\}`))![1]!
  const fields = [...block.matchAll(/^ {4}(\w+): (.*)$/gm)].map((m) => ({ name: m[1]!, type: m[2]! }))
  expect(fields.map((f) => f.name)).toEqual(columns)
  expect(TABLES[name]!.bools ?? []).toEqual(fields.filter((f) => f.type.includes('boolean')).map((f) => f.name))
  expect(TABLES[name]!.json ?? []).toEqual(fields.filter((f) => /\[\]|Json/.test(f.type)).map((f) => f.name))
})
it('syncs exactly the tables that the Worker serves', () => {
  expect([...SYNC_TABLES].sort()).toEqual(Object.keys(TABLES).sort())
})
