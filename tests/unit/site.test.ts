import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FOODS } from '../../src/lib/food.ts'
import { siteData } from '../../tools/site/data.ts'

describe('what the website shows', () => {
  const site = JSON.parse(readFileSync('src/site/site.json', 'utf8')) as ReturnType<typeof siteData>
  it('comes from the catalog as it is now', () => {
    const catalog = JSON.parse(readFileSync('worker/catalog.json', 'utf8')) as Parameters<typeof siteData>[0]
    expect(site).toEqual(JSON.parse(JSON.stringify(siteData(catalog))))
  })
  it('lights a muscle and has pictures for every exercise', () => {
    for (const m of Object.values(site.moves).flat()) {
      expect(m.lit.primary.length, m.name).toBeGreaterThan(0)
      for (const who of ['man', 'woman']) expect(existsSync(`public/art/moves/${who}/${m.file}.webp`), m.name).toBe(true)
    }
  })
  it('gives the right number of foods', () => {
    const more = JSON.parse(readFileSync('public/food/more.json', 'utf8')) as unknown[]
    expect(readFileSync('src/site/Site.tsx', 'utf8')).toContain(`Search ${(FOODS.length + more.length).toLocaleString('en')} foods`)
  })
})
