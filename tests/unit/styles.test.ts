import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('the Clips styles never reach the other screens', () => {
  const read = (f: string) => readFileSync(`src/styles/${f}`, 'utf8').replace(/\/\*[^]*?\*\//g, '')
  const others = readdirSync('src/styles')
    .filter((f) => f.endsWith('.css') && f !== 'community.css')
    .map(read)
    .join('\n')
  // Two classes in one selector, such as .btns.stacked, are narrow enough when one of them is new.
  const first = [...read('community.css').matchAll(/(?:^|[,{}])\s*\.([a-z][\w-]*)(?![\w.-])/g)].map((m) => m[1]!)
  expect(first).toContain('post')
  expect([...new Set(first)].filter((c) => new RegExp(`\\.${c}(?![\\w-])`).test(others))).toEqual([])
})
