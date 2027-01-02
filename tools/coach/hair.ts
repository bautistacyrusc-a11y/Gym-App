/** Hairstyles to choose from for "my 3D body". Each one is fitted to both heads. Shapes are those of MakeHuman (CC0). */
import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { root } from '../seed/tsv.ts'
import { PEOPLE } from './people.ts'
import { fit, settle, shape } from './source.ts'

const assets = process.argv[process.argv.indexOf('--assets') + 1]!
const STYLES = {
  short: 'hair_short02',
  neat: 'hair_short04',
  full: 'hair_short01',
  curly: 'hair_afro01',
  bob: 'hair_bob02',
  tied: 'hair_ponytail01',
}
const dir = join(root, 'public/coach/hair')
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
const hash = (b: string | Buffer) => createHash('sha256').update(b).digest('hex').slice(0, 10)
const index: Record<string, { picture: string; man: string; woman: string }> = {}
for (const [style, pack] of Object.entries(STYLES)) {
  const picture = await sharp(join(assets, `textures/${pack}.png`))
    .resize(512, 512, { fit: 'fill' })
    .webp({ quality: 74, alphaQuality: 80 })
    .toBuffer()
  const files = { picture: `/coach/hair/${style}.${hash(picture)}.webp`, man: '', woman: '' }
  writeFileSync(join(root, 'public', files.picture), picture)
  for (const who of ['man', 'woman'] as const) {
    const { base, pos } = shape(assets, PEOPLE[who].recipe)
    settle(base, pos)
    const shoes = fit(join(assets, 'proxies/shoes_shoes05.pack'), pos).pos
    let ground = Infinity
    for (let i = 1; i < shoes.length; i += 3) ground = Math.min(ground, shoes[i]!)
    const g = fit(join(assets, `proxies/${pack}.pack`), pos)
    const [v, t, uv, sizes] = [g.a.faceVerts!, g.a.faceUVs!, g.a.uvs!, g.a.faceSizes]
    const seen = new Map<string, number>()
    const out = { points: [] as number[], uv: [] as number[], index: [] as number[] }
    for (let i = 0, f = 0; i < v.length; f++) {
      const n = sizes ? sizes[f]! : 4
      const ids = Array.from({ length: n }, (_, j) => {
        const key = `${v[i + j]}/${t[i + j]}`
        if (!seen.has(key)) {
          seen.set(key, seen.size)
          for (let k = 0; k < 3; k++) out.points.push(Math.round((g.pos[3 * v[i + j]! + k]! - (k === 1 ? ground : 0)) * 1e3))
          out.uv.push(Math.round(uv[2 * t[i + j]!]! * 1e4), Math.round((1 - uv[2 * t[i + j]! + 1]!) * 1e4))
        }
        return seen.get(key)!
      })
      for (let j = 2; j < n; j++) out.index.push(ids[0]!, ids[j - 1]!, ids[j]!)
      i += n
    }
    const json = JSON.stringify(out)
    files[who] = `/coach/hair/${style}-${who}.${hash(json)}.json`
    writeFileSync(join(root, 'public', files[who]), json)
    console.log(style, who, out.points.length / 3, (json.length / 1e3).toFixed(0), 'kB')
  }
  index[style] = files
}
writeFileSync(join(root, 'src/coach/hair.json'), `${JSON.stringify(index, null, 2)}\n`)
