/** Renders a still picture for each catalog exercise and for each part of the body, with both people. `--parts` draws only the parts. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { createServer } from 'vite'
import type { Role } from '../../src/data/types.ts'
import { list, readTsv, root } from '../seed/tsv.ts'
import { PARTS } from '../../src/lib/parts.ts'
import type { Look, Stills } from './stills-scene.ts'

const LOOKS: Record<(typeof PARTS)[number]['id'], Look> = {
  chest: [1.3, 0.62, 0],
  back: [1.26, 0.72, 180],
  shoulders: [1.36, 0.68, 20],
  biceps: [1.26, 0.7, 25],
  triceps: [1.26, 0.7, 150],
  forearms: [1.0, 1.0, 0],
  abs: [1.2, 0.42, 0],
  'lower-back': [1.1, 0.62, 180],
  glutes: [0.95, 0.95, 205],
  'front-thighs': [0.62, 0.78, 0],
  'back-thighs': [0.62, 0.78, 180],
  calves: [0.34, 0.66, 180],
}
/** What lights up in the pictures. Only what shows on the skin, so each one has a clear shape. */
const LIT: Record<(typeof PARTS)[number]['id'], string[]> = {
  chest: ['pectoralis-major'],
  back: ['latissimus-dorsi', 'trapezius', 'rhomboids'],
  shoulders: ['deltoid'],
  biceps: ['biceps-brachii'],
  triceps: ['triceps-brachii'],
  forearms: ['forearm-flexors', 'forearm-extensors', 'brachioradialis'],
  abs: ['rectus-abdominis', 'obliques'],
  'lower-back': ['erector-spinae', 'quadratus-lumborum'],
  glutes: ['gluteals'],
  'front-thighs': ['quadriceps'],
  'back-thighs': ['hamstrings'],
  calves: ['triceps-surae'],
}
const muscles = readTsv('muscles.tsv').map((m) => ({ id: m.id!, region: m.region!, group: m.group }))
const server = await createServer({ root, configFile: false, server: { port: 4198, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
/** Draws everything with one person. Returns the file name of each exercise. */
async function draw(who: 'man' | 'woman') {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(`http://localhost:4198/tools/coach/stills.html?who=${who}`)
  await page.waitForFunction(() => 'stills' in window, null, { timeout: 60_000 })
  const plain = muscles.map(({ id, region }) => ({ id, region }))
  const parts = join(root, 'public/art/parts', who)
  mkdirSync(parts, { recursive: true })
  for (const p of PARTS) {
    const ids = muscles.filter((m) => LIT[p.id].includes(m.group || m.id)).map((m) => m.id)
    const url = await page.evaluate(([i, m, l]) => (window as unknown as Stills).stills.part(i, m, l), [ids, plain, LOOKS[p.id]] as [
      string[],
      { id: string; region: string }[],
      Look,
    ])
    await sharp(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
      .resize(240)
      .webp({ quality: 76, alphaQuality: 70 })
      .toFile(join(parts, `${p.id}.webp`))
  }
  if (process.argv.includes('--parts')) return
  const out = join(root, 'public/art/moves', who)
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
    const url = await page.evaluate(([n, r, m]) => (window as unknown as Stills).stills.shoot(n, r, m), [e.name!, [...roles], plain] as [
      string,
      [string, Role][],
      { id: string; region: string }[],
    ])
    const file = e.name!.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    files[e.name!] = file
    const { size } = await sharp(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
      .resize(320)
      .webp({ quality: 72, alphaQuality: 70 })
      .toFile(join(out, `${file}.webp`))
    bytes += size
  }
  writeFileSync(join(root, 'src/coach/stills.json'), `${JSON.stringify(files, null, 2)}\n`)
  console.log(`${who}: ${Object.keys(files).length} pictures, ${Math.round(bytes / 1024)} kB`)
}
try {
  await Promise.all([draw('man'), draw('woman')])
} finally {
  await browser.close()
  await server.close()
}
