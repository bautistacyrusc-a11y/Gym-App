/** Renders one still picture for each catalog exercise into public/art/moves. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { createServer } from 'vite'
import type { Role } from '../../src/data/types.ts'
import { list, readTsv, root } from '../seed/tsv.ts'
import type { Stills } from './stills-scene.ts'

const muscles = readTsv('muscles.tsv').map((m) => ({ id: m.id!, region: m.region!, group: m.group }))
const out = join(root, 'public/art/moves')
const server = await createServer({ root, configFile: false, server: { port: 4198, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://localhost:4198/tools/coach/stills.html')
  await page.waitForFunction(() => 'stills' in window, null, { timeout: 60_000 })
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const files: Record<string, string> = {}
  let bytes = 0
  for (const e of readTsv('exercises.tsv')) {
    const roles = new Map<string, Role>()
    for (const [column, role] of [
      ['assisting', 'assisting'],
      ['primary', 'primary'],
    ] as const)
      for (const id of list(e[column])) for (const m of muscles) if (m.id === id || m.group === id) roles.set(m.id, role)
    const url = await page.evaluate(([n, r, m]) => (window as unknown as Stills).stills.shoot(n, r, m), [
      e.name!,
      [...roles],
      muscles.map(({ id, region }) => ({ id, region })),
    ] as [string, [string, Role][], { id: string; region: string }[]])
    const file = e.name!.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    files[e.name!] = file
    const { size } = await sharp(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
      .resize(320)
      .webp({ quality: 72, alphaQuality: 70 })
      .toFile(join(out, `${file}.webp`))
    bytes += size
  }
  writeFileSync(join(root, 'src/coach/stills.json'), `${JSON.stringify(files, null, 2)}\n`)
  console.log(`${Object.keys(files).length} pictures, ${Math.round(bytes / 1024)} kB`)
} finally {
  await browser.close()
  await server.close()
}
