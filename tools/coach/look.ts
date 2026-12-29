import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { list, readTsv, root } from '../seed/tsv.ts'
const [out, who, cols, w, h, shots] = process.argv.slice(2) as [string, string, string, string, string, string]
const muscles = readTsv('muscles.tsv').map((m) => ({ id: m.id!, region: m.region!, group: m.group }))
const roles: Record<string, [string, string][]> = {}
for (const e of readTsv('exercises.tsv')) {
  const r = new Map<string, string>()
  for (const c of ['assisting', 'primary'] as const)
    for (const id of list(e[c])) for (const m of muscles) if (m.id === id || m.group === id) r.set(m.id, c)
  roles[e.name!] = [...r]
}
const server = await createServer({ root, configFile: false, server: { port: 0, hmr: false }, logLevel: 'error' })
await server.listen()
const b = await chromium.launch()
const p = await b.newPage()
p.on('pageerror', (e) => console.error(e.message))
await p.goto(`${server.resolvedUrls!.local[0]}tools/coach/look.html`)
await p.waitForFunction(() => 'look' in window)
const url = await p.evaluate(
  ([a, s, c, x, y, lit]) =>
    (window as never as { look: (...z: unknown[]) => Promise<string> }).look(
      a,
      JSON.parse(s!),
      +c!,
      +x!,
      +y!,
      lit ? JSON.parse(lit) : undefined,
    ),
  [who, shots, cols, w, h, process.argv[8] ? JSON.stringify({ roles, muscles }) : ''],
)
writeFileSync(out, Buffer.from(url.split(',')[1]!, 'base64'))
await b.close()
await server.close()
