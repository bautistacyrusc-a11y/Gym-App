/**
 * Renders the pictures in public/art from the shipped muscle model: two banners, and one small
 * picture for each muscle group or single muscle that is the main target of an exercise.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { createServer } from 'vite'
import { list, readTsv, root } from '../seed/tsv.ts'
import type { Art, Shot } from './art-scene.ts'

const muscles = readTsv('muscles.tsv')
const wanted = new Map<string, string[]>()
for (const g of readTsv('muscle-groups.tsv'))
  wanted.set(
    g.id!,
    muscles.filter((m) => m.group === g.id).map((m) => m.id!),
  )
for (const e of readTsv('exercises.tsv'))
  for (const id of list(e.primary)) if (muscles.some((m) => m.id === id && !m.group)) wanted.set(id, [id])

const server = await createServer({ root, configFile: false, server: { port: 4199, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://localhost:4199/tools/atlas/art.html')
  await page.waitForFunction(() => 'art' in window, null, { timeout: 60_000 })
  const shoot = async (shot: Shot) => {
    const url = await page.evaluate((s) => (window as unknown as { art: Art }).art.shoot(s), shot)
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
  }
  mkdirSync(join(root, 'public/art/muscles'), { recursive: true })
  const banner = async (name: string, shot: Shot) =>
    sharp(await shoot(shot))
      .webp({ quality: 76, alphaQuality: 80 })
      .toFile(join(root, `public/art/${name}.webp`))
  await banner('hero', { width: 900, height: 1040, angle: 212, target: [0, 1.3, 0], distance: 2.35, shift: 0.2, trail: 0.5 })
  await banner('back', { width: 1000, height: 520, angle: 200, target: [0, 1.33, 0], distance: 1.75, shift: 0.24, trail: 0.35 })

  for (const [key, ids] of wanted) {
    const at = await page.evaluate((x) => (window as unknown as { art: Art }).art.find(x), ids)
    const [x, y, z] = at.center as [number, number, number]
    const layer = Math.min(...muscles.filter((m) => ids.includes(m.id!)).map((m) => Number(m.layer)))
    const size = Math.max(...at.size)
    const png = await shoot({
      width: 288,
      height: 288,
      angle: z >= -0.005 ? 18 : 198,
      target: [x, y, 0],
      distance: Math.min(3.4, Math.max(1.1, size * 3)),
      lit: ids,
      hide: muscles.filter((m) => Number(m.layer) < layer).map((m) => m.id!),
    })
    await sharp(png)
      .resize(144)
      .webp({ quality: 78 })
      .toFile(join(root, `public/art/muscles/${key}.webp`))
  }
  writeFileSync(join(root, 'src/atlas/art.json'), `${JSON.stringify([...wanted.keys()].sort(), null, 2)}\n`)
  console.log(`${wanted.size} muscle pictures and 2 banners written to public/art`)
} finally {
  await browser.close()
  await server.close()
}
