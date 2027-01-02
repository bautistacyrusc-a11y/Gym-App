/** Finds the 478 points of the face finder on both heads, so that a scanned face can be laid on them. */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { root } from '../seed/tsv.ts'
import { triangles } from './delaunay.ts'

const server = await createServer({ root, configFile: false, server: { port: 0, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
for (const who of ['man', 'woman'] as const) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/coach/face.html`)
  await page.waitForFunction(() => 'marks' in window)
  const r = await page.evaluate(
    (w) =>
      (
        window as never as {
          marks: (w: string) => Promise<{ skin: number[]; points: number[][]; flat: [number, number][]; picture: string }>
        }
      ).marks(w),
    who,
  )
  const index = triangles(r.flat)
  writeFileSync(
    join(root, `src/coach/face-${who}.json`),
    `${JSON.stringify({ skin: r.skin, points: r.points.flat(), index: index.flat() })}\n`,
  )
  if (process.env.LOOK) writeFileSync(`${process.env.LOOK}/face-${who}.png`, Buffer.from(r.picture.split(',')[1]!, 'base64'))
  console.log(who, 'skin', r.skin.join(' '), r.points.length, 'points', index.length, 'triangles')
}
await browser.close()
await server.close()
