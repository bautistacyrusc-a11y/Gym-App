/**
 * Plays every movement with both bodies and lists whatever passes through the body, sinks into the ground or hangs in the air.
 * Names of exercises can follow to check only those. Ends with an error when something is found.
 */
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import type { Who } from '../../src/coach/figure.ts'
import { motionNames } from '../../src/coach/moves.ts'
import { root } from '../seed/tsv.ts'
import type { Check, Trouble } from './check-scene.ts'

const asked = process.argv.slice(2)
const names = asked.length ? asked : motionNames()
const server = await createServer({ root, configFile: false, server: { port: 0, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const found = new Map<string, string[]>()
try {
  const jobs = (['man', 'woman'] as Who[]).flatMap((who) => names.map((name) => [who, name] as const))
  const url = `${server.resolvedUrls!.local[0]}tools/coach/check.html`
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      const page = await browser.newPage()
      page.on('pageerror', (e) => console.error(e.message))
      await page.goto(url)
      await page.waitForFunction(() => 'check' in window, null, { timeout: 60_000 })
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const list: Trouble[] = await page.evaluate(
          ([w, n]) => (window as unknown as Check).check(w, n, 8),
          job as unknown as [Who, string],
        )
        for (const x of list)
          found.set(job[1], [...(found.get(job[1]) ?? []), `${job[0]}: ${x.what} ${(x.depth * 100).toFixed(1)} cm at ${x.at.toFixed(1)} s`])
      }
    }),
  )
} finally {
  await browser.close()
  await server.close()
}
for (const n of names) for (const line of found.get(n) ?? []) console.log(`${n} | ${line}`)
console.log(`${names.length} movements checked with both bodies, ${found.size} with something to fix.`)
process.exit(found.size ? 1 : 0)
