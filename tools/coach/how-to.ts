/** Turns data/how-to.txt into the module the app loads, and checks it against the catalog. */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readTsv, root } from '../seed/tsv.ts'

const names = readTsv('exercises.tsv').map((e) => e.name!)
const rows = readFileSync(join(root, 'data/how-to.txt'), 'utf8')
  .split('\n')
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => l.split(' | '))
const parts = (s: string) => s.split(' > ').map((x) => x.trim())
const guide = Object.fromEntries(rows.map(([name, steps, avoid]) => [name!, { steps: parts(steps!), avoid: parts(avoid!) }]))
const gaps = [
  ...names.filter((n) => !guide[n]).map((n) => `missing ${n}`),
  ...Object.keys(guide)
    .filter((n) => !names.includes(n))
    .map((n) => `unknown ${n}`),
]
if (gaps.length) throw new Error(gaps.join('\n'))
writeFileSync(join(root, 'src/coach/how-to.json'), `${JSON.stringify(guide)}\n`)
console.log(`${rows.length} exercises`)
