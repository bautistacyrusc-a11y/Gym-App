import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import guide from '../../src/coach/how-to.json'
import { litOf } from '../../src/coach/lit.ts'
import { motionFor, motionNames } from '../../src/coach/moves.ts'
import person from '../../src/coach/person.json'
import { Rig } from '../../src/coach/rig.ts'
import stills from '../../src/coach/stills.json'
import { list, readTsv } from '../../tools/seed/tsv.ts'

const catalog = readTsv('exercises.tsv')
const muscles = readTsv('muscles.tsv').map((m) => ({ id: m.id!, region: m.region!, group: m.group }))
const names = catalog.map((e) => e.name!).sort()

describe('demonstrations', () => {
  it('cover every catalog exercise with a movement, words and a picture', () => {
    expect(motionNames().sort()).toEqual(names)
    expect(Object.keys(guide).sort()).toEqual(names)
    expect(Object.keys(stills).sort()).toEqual(names)
    for (const who of ['man', 'woman'])
      for (const file of Object.values(stills)) expect(existsSync(`public/art/moves/${who}/${file}.webp`), `${who} ${file}`).toBe(true)
    for (const [name, g] of Object.entries(guide)) {
      expect(g.steps.length, name).toBeGreaterThanOrEqual(3)
      expect(g.avoid.length, name).toBeGreaterThanOrEqual(1)
    }
  })

  it.each(['man', 'woman'] as const)('keep the hands and feet of the %s where they belong', async (who) => {
    // The skeleton is all that matters here, so pictures do not have to be decoded.
    vi.stubGlobal('self', globalThis)
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 1, height: 1, close() {} }))
    const file = readFileSync(`public${person[who].file}`)
    const rig = await Rig.load(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer)
    for (const name of names) {
      const m = motionFor(name)!
      expect(m.cues.length, name).toBeGreaterThan(0)
      for (const t of m.stops) {
        rig.pose(m.pose(t))
        for (const [limb, miss] of Object.entries(rig.misses)) expect(miss, `${name}, ${limb} at ${t.toFixed(1)} s`).toBeLessThan(0.12)
      }
    }
  })

  it.each(['man', 'woman'] as const)('light a real area of the %s for every muscle an exercise names', (who) => {
    const areas = JSON.parse(readFileSync(`public${person[who].regions}`, 'utf8')) as Record<'skin' | 'shorts', Record<string, string>>
    for (const e of catalog)
      for (const id of [...list(e.primary), ...list(e.assisting)]) {
        const roles = new Map(muscles.filter((m) => m.id === id || m.group === id).map((m) => [m.id, 'primary' as const]))
        const { lit, foot } = litOf(roles, muscles)
        expect(foot !== undefined || [...lit.keys()].some((k) => k in areas.skin || k in areas.shorts), `${e.name}: ${id}`).toBe(true)
      }
  })

  it('light one side when only one is chosen', () => {
    const { lit } = litOf(new Map([['soleus', 'primary']]), muscles, 'left')
    expect([...lit.keys()].sort()).toEqual(['soleus|left', 'soleus|midline'])
  })
})
