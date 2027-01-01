/**
 * Builds the food list from data/foods.txt.
 * Nutrition comes from the USDA rows of the npm package tempo-food-db, pictures from @lobehub/fluent-emoji-3d.
 *   FOOD_ASSETS=/folder/with/both npm run food:build
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const from = process.env.FOOD_ASSETS
if (!from) throw new Error('Set FOOD_ASSETS to a folder that holds tempo-food-db and fluent-emoji-3d')
interface Row {
  name: string
  kcal_per_100g: number
  protein_g: number
  carbs_g: number
  fat_g: number
  source: string | null
}
const usda = new Map<string, Row[]>()
for (const r of JSON.parse(readFileSync(join(from, 'tempo-food-db/data/tempolife-foods.json'), 'utf8')) as Row[])
  if (r.source === 'usda_sr_legacy') usda.set(r.name, [...(usda.get(r.name) ?? []), r])

const art = 'public/art/food'
rmSync(art, { recursive: true, force: true })
mkdirSync(art, { recursive: true })
const assets = join(from, 'fluent-emoji-3d/assets')
const files = readdirSync(assets)
const drawn = new Set<string>()
async function picture(emoji: string) {
  const code = emoji.codePointAt(0)!.toString(16)
  if (!drawn.has(code)) {
    const file = files.find((f) => f === `${code}.webp` || f === `${code}-fe0f.webp`)
    if (!file) throw new Error(`No picture for ${emoji}`)
    drawn.add(code)
    await sharp(join(assets, file))
      .resize(144)
      .webp({ quality: 80, alphaQuality: 80 })
      .toFile(join(art, `${code}.webp`))
  }
  return code
}

const problems: string[] = []
const foods = []
for (const line of readFileSync('data/foods.txt', 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue
  const [name, source, emoji, group, portions, words] = line.split('|').map((x) => x.trim()) as [
    string,
    string,
    string,
    string,
    string,
    string,
  ]
  const [, exact, kcal] = source.match(/^(.*?)(?:@(\d+))?$/)!
  const hits = (usda.get(exact!) ?? []).filter((r) => !kcal || Math.round(r.kcal_per_100g) === Number(kcal))
  const values = new Set(hits.map((r) => [r.kcal_per_100g, r.protein_g, r.carbs_g, r.fat_g].join()))
  if (values.size !== 1) {
    problems.push(`${name}: ${values.size ? `${values.size} different entries` : 'nothing'} for "${source}"`)
    continue
  }
  const r = hits[0]!
  foods.push({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    source: exact,
    picture: await picture(emoji),
    group,
    per100: [r.kcal_per_100g, r.protein_g, r.carbs_g, r.fat_g],
    portions: portions.split(',').map((p) => {
      const [, label, grams] = p.trim().match(/^(.+) (\d+)$/)!
      return [label, Number(grams)]
    }),
    words,
  })
}
for (const [i, f] of foods.entries()) if (foods.findIndex((x) => x.id === f.id) !== i) problems.push(`${f.name}: the name is used twice`)
if (problems.length) throw new Error(problems.join('\n'))
// Pictures for the groups, for foods people add themselves, for saved meals and for dishes of the long list.
for (const e of ['🍽', '⭐', '🕒', '👥', '🍱', '🍢', '🧋', '🍣', '🍹', '🍋', '🎃', '🌶'])
  await picture(e).catch(() => console.log('left out', e))
writeFileSync('src/lib/foods.json', `[\n${foods.map((f) => `  ${JSON.stringify(f)}`).join(',\n')}\n]\n`)
for (const f of ['manifest.json', 'LICENSE-pictures.txt']) copyFileSync(`tools/food/${f}`, join(art, f))
console.log(foods.length, 'foods,', drawn.size, 'pictures')
