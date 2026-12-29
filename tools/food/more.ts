/**
 * Builds the long food list, public/food/more.json, that the app loads when someone adds food.
 *   FOOD_ASSETS=/folder npm run food:more
 * The folder holds the npm package tempo-food-db and off.jsonl, which tools/food/off.py makes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const from = process.env.FOOD_ASSETS
if (!from) throw new Error('Set FOOD_ASSETS to a folder that holds tempo-food-db and off.jsonl')
type Four = [number, number, number, number]
/** key, name, picture, group, values of 100 g, portions, other words */
type Out = [string, string, string, string, Four, [string, number][], string]
interface Usda {
  name: string
  category: string
  kcal_per_100g: number
  protein_g: number
  carbs_g: number
  fat_g: number
  source: string | null
}
const usda = (JSON.parse(readFileSync(join(from, 'tempo-food-db/data/tempolife-foods.json'), 'utf8')) as Usda[]).filter(
  (r) => r.source === 'usda_sr_legacy',
)
const values = (r: Usda): Four => [r.kcal_per_100g, r.protein_g, r.carbs_g, r.fat_g]
const r1 = (n: number) => Math.round(n * 10) / 10
const slug = (s: string) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const code = (emoji: string) => emoji.codePointAt(0)!.toString(16)
const problems: string[] = []
const short = JSON.parse(readFileSync('src/lib/foods.json', 'utf8')) as { id: string; name: string; source: string }[]
const taken = new Set(short.map((f) => f.id))
const names = new Set(short.map((f) => slug(f.name)))

// 1. Dishes, from their ingredients.
const dishes: Out[] = []
const alias = new Map<string, Four>()
for (const line of readFileSync('data/dishes.txt', 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue
  if (line.startsWith('$')) {
    const [, key, exact, kcal] = line.match(/^\$(\w+) = (.*?)(?:@(\d+))?$/)!
    const hits = usda.filter((r) => r.name === exact && (!kcal || Math.round(r.kcal_per_100g) === Number(kcal)))
    if (exact === '-') alias.set(key!, [0, 0, 0, 0])
    else if (new Set(hits.map((h) => values(h).join())).size !== 1)
      problems.push(`${key}: ${hits.map((h) => h.kcal_per_100g).join(' or ') || 'nothing'} for "${exact}"`)
    else alias.set(key!, values(hits[0]!))
    continue
  }
  const [name, emoji, group, portions, words, weight, parts] = line.split('|').map((x) => x.trim()) as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ]
  const total: Four = [0, 0, 0, 0]
  let raw = 0
  for (const p of parts.split(',')) {
    const [, key, grams] = p.trim().match(/^(\w+) (-?\d+)$/)!
    const v = alias.get(key!)
    if (!v) {
      problems.push(`${name}: ${key} is not known`)
      continue
    }
    if (Number(grams) > 0) raw += Number(grams)
    v.forEach((x, i) => (total[i]! += (x * Number(grams)) / 100))
  }
  if (Number(weight) > raw * 1.02) problems.push(`${name}: ${weight} g made from ${raw} g`)
  const id = slug(name)
  if (taken.has(id)) problems.push(`${name}: the name is used twice`)
  taken.add(id)
  names.add(id)
  dishes.push([
    id,
    name,
    code(emoji),
    group,
    total.map((x) => r1((x / Number(weight)) * 100)) as Four,
    portions.split(',').map((p) => {
      const [, label, grams] = p.trim().match(/^(.+) (\d+)$/)!
      return [label!, Number(grams)]
    }),
    words,
  ])
}
if (problems.length) throw new Error(problems.join('\n'))

/** The first match gives the picture and, for brands, the group. */
const LOOKS: [RegExp, string, string][] = [
  [/noodle|ramen|mami|pancit|canton|bihon|udon|soba|pho\b/, '🍜', 'meals'],
  [/pasta|spaghetti|macaroni|penne|lasagn|fusilli|ravioli/, '🍝', 'grains'],
  [/pizza/, '🍕', 'fast'],
  [/burger|whopper|big mac/, '🍔', 'fast'],
  [/hot ?dog|frankfurter|sausage|longganisa|vienna|chorizo|salami|bratwurst/, '🌭', 'protein'],
  [/french fries|fries\b/, '🍟', 'fast'],
  [/burrito|wrap\b|fajita/, '🌯', 'fast'],
  [/taco\b|nacho/, '🌮', 'fast'],
  [/sandwich(?! cookie| biscuit)/, '🥪', 'fast'],
  [/ice cream|gelato|sorbet|frozen yogurt|sundae/, '🍨', 'sweets'],
  [/chewing gum|cand(y|ies)|gummi|lollipop|jelly bean|marshmallow|caramel|toffee|mint/, '🍬', 'sweets'],
  [/cookie|biscuit|graham|oreo|wafer|cream-o|fita|digestive/, '🍪', 'sweets'],
  [/chocolate|cocoa|kitkat|snickers|choco/, '🍫', 'sweets'],
  [/doughnut|donut/, '🍩', 'sweets'],
  [/muffin|cupcake/, '🧁', 'sweets'],
  [/\bpie\b/, '🥧', 'sweets'],
  [/cake|brownie/, '🍰', 'sweets'],
  [/pudding|custard|gelatin|flan|jelly/, '🍮', 'sweets'],
  [/chips|crisps|pringles|piattos|nova|chippy|curls|puffs|snack/, '🍟', 'snacks'],
  [/popcorn/, '🍿', 'snacks'],
  [/pretzel/, '🥨', 'snacks'],
  [/cracker|skyflakes/, '🍘', 'snacks'],
  [/peanut butter/, '🥜', 'fats'],
  [/peanut|cashew|almond|pistachio|walnut|\bnuts?\b|seeds/, '🥜', 'snacks'],
  [/coffee|espresso|latte|cappuccino|kopiko|nescafe/, '☕', 'drinks'],
  [/\btea\b/, '🍵', 'drinks'],
  [/beer|\bale\b/, '🍺', 'drinks'],
  [/wine/, '🍷', 'drinks'],
  [/energy drink|cobra|red bull|sting/, '⚡', 'drinks'],
  [/juice|nectar|smoothie/, '🧃', 'drinks'],
  [/soda|cola|coke|soft drink|drink|beverage|water|lemonade/, '🥤', 'drinks'],
  [/cereal|oat|granola|muesli|corn flakes/, '🥣', 'grains'],
  [/yogh?urt/, '🍦', 'dairy'],
  [/cheese|cheddar|mozzarella/, '🧀', 'dairy'],
  [/milk|creamer/, '🥛', 'dairy'],
  [/\beggs?\b/, '🥚', 'dairy'],
  [/butter|margarine|spread|lard|shortening/, '🧈', 'fats'],
  [/honey|syrup|molasses|\bjams?\b|marmalade|preserves/, '🍯', 'sweets'],
  [/mayonnaise|sauce|ketchup|catsup|dressing|vinegar|gravy|mustard|\bdip\b|paste|seasoning|bouillon/, '🥫', 'fats'],
  [/\boils?\b/, '🫒', 'fats'],
  [/soup|broth|chowder/, '🍲', 'meals'],
  [/rice\b/, '🍚', 'grains'],
  [/bread|\bbuns?\b|rolls?\b|toast|bagel|croissant/, '🍞', 'grains'],
  [/tortilla|pita|naan/, '🫓', 'grains'],
  [/shrimp|prawn|crab|lobster/, '🍤', 'protein'],
  [/squid|octopus/, '🦑', 'protein'],
  [/oyster|clam|mussel|scallop|mollusk/, '🦪', 'protein'],
  [/tuna|fish|salmon|sardine|mackerel|milkfish|bangus|anchov|herring|seafood/, '🐟', 'protein'],
  [/chicken|poultry/, '🍗', 'protein'],
  [/turkey/, '🦃', 'protein'],
  [/bacon|pork belly/, '🥓', 'protein'],
  [/beef|veal|bison|steak|lamb|corned/, '🥩', 'protein'],
  [/pork|ham\b|luncheon|spam|meat/, '🍖', 'protein'],
  [/tofu|soybean|\bbeans?\b|lentil|chickpea|mung/, '🫘', 'veg'],
  [/coconut/, '🥛', 'fats'],
  [/mango/, '🥭', 'fruit'],
  [/banana|plantain/, '🍌', 'fruit'],
  [/pineapple/, '🍍', 'fruit'],
  [/apple/, '🍎', 'fruit'],
  [/orange|tangerine|mandarin/, '🍊', 'fruit'],
  [/strawberr/, '🍓', 'fruit'],
  [/berr/, '🫐', 'fruit'],
  [/grape|raisin/, '🍇', 'fruit'],
  [/melon/, '🍉', 'fruit'],
  [/peach|apricot|nectarine/, '🍑', 'fruit'],
  [/pear/, '🍐', 'fruit'],
  [/cherr/, '🍒', 'fruit'],
  [/sweet potato|yam/, '🍠', 'veg'],
  [/potato/, '🥔', 'veg'],
  [/tomato/, '🍅', 'veg'],
  [/corn/, '🌽', 'veg'],
  [/carrot/, '🥕', 'veg'],
  [/pepper/, '🫑', 'veg'],
  [/onion/, '🧅', 'veg'],
  [/broccoli|cauliflower/, '🥦', 'veg'],
  [/mushroom/, '🍄', 'veg'],
  [/salad/, '🥗', 'veg'],
]
const look = (text: string) => LOOKS.find(([p]) => p.test(text.toLowerCase()))

// 2. The other foods of the USDA. Estonian names, as the package writes them.
const KIND: Record<string, [string, string]> = {
  'Liha ja linnuliha': ['protein', '🍖'],
  Köögivili: ['veg', '🥬'],
  'Leivad ja pagarittooted': ['grains', '🍞'],
  Valmistoidud: ['meals', '🥘'],
  'Magustoidud ja küpsetised': ['sweets', '🍰'],
  'Puuviljad ja marjad': ['fruit', '🍎'],
  Joogid: ['drinks', '🥤'],
  Kaunviljad: ['veg', '🫘'],
  'Kala ja mereannid': ['protein', '🐟'],
  Piimatooted: ['dairy', '🥛'],
  'Rasvad ja õlid': ['fats', '🫒'],
  Hommikusöögid: ['grains', '🥣'],
  'Teravili ja pasta': ['grains', '🍚'],
  Supid: ['meals', '🍲'],
  'Snäkid ja suupisted': ['snacks', '🍿'],
  'Pähklid ja seemned': ['snacks', '🥜'],
  'Kartulid ja mugulad': ['veg', '🥔'],
  'Kastmed ja maitsed': ['fats', '🥫'],
  'Vürtsid ja maitseained': ['fats', '🧅'],
  Munad: ['dairy', '🥚'],
}
/** Upper case marks a brand there. */
const calm = (s: string) => s.replace(/\b[A-Z][A-Z'’&]{3,}\b/g, (w) => w[0] + w.slice(1).toLowerCase()).replace(/\bMcdonald/g, 'McDonald')
const range = new Map<string, [number, number]>()
for (const r of usda) {
  const [low, high] = range.get(r.name) ?? [Infinity, 0]
  range.set(r.name, [Math.min(low, r.kcal_per_100g), Math.max(high, r.kcal_per_100g)])
}
const used = new Set(short.map((f) => f.source))
const basics: Out[] = []
for (const r of usda) {
  if (used.has(r.name) || /babyfood|infant|formula, |toddler|industrial|confection fat|principal uses/i.test(r.name)) continue
  const name = calm(r.name.replace(/\s*\((?:may contain|includes foods|liquid expressed)[^)]*\)/gi, '')).trim()
  const id = slug(name).slice(0, 76)
  // Some meats share one name with very different numbers, because the fat was cut off or not. Those would leave people guessing.
  const [low, high] = range.get(r.name)!
  if (high > low * 1.2 + 5) continue
  if (name.length > 80 || taken.has(`u-${id}`) || names.has(slug(name))) continue
  taken.add(`u-${id}`)
  names.add(slug(name))
  const [group, picture] = KIND[r.category]!
  basics.push([`u-${id}`, name, code(look(name)?.[1] ?? picture), group, values(r).map(r1) as Four, [['100 g', 100]], ''])
}

// 3. Packaged food, from Open Food Facts.
interface Off {
  [k: string]: string
}
const HERE = /Philippines/
const ENGLISH = /United States|United Kingdom|Australia|Canada|Ireland|New Zealand|Singapore|Malaysia|Hong Kong|World/
const EUROPE = /France|Germany|Belgium|Spain|Italy|Switzerland|Netherlands|Poland|Austria|Portugal/
const FOREIGN =
  /[^\u0020-\u007e\u00a0-\u00ff’‘–®™]|\b(de|des|du|aux?|au|et|la|le|les|mit|und|ohne|con|sin|y|al|der|die|das|bio|sans|avec|di|della|ze|van|met|en|til|og|med|para|sem|com|natur|vanille|lait|fromage|chocolat|citron|gem\u00fcse|milch|queso|leche|mandeln|noix|haut|entier|demi|jambon|poulet|thon|vert\w*|noire?|blanc|gemahlen|kurkuma|naturell?e?|nature)\b/i
const RUDE = /https?|www\.|@|test\b|unknown|^\W*\d+\W*$/i
const brands: (Out & { rank?: number })[] = []
const rank = new Map<string, number>()
for (const line of readFileSync(join(from, 'off.jsonl'), 'utf8').split('\n')) {
  if (!line) continue
  const p = JSON.parse(line) as Off
  const here = HERE.test(p.countries_en!)
  if (!here && !ENGLISH.test(p.countries_en!)) continue
  const v = ['energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g'].map((k) => Number(p[k])) as Four
  const [kcal, protein, carbs, fat] = v
  if (v.some((x) => !Number.isFinite(x) || x < 0) || kcal > 902 || protein + carbs + fat > 102) continue
  const sum = protein * 4 + carbs * 4 + fat * 9 + Number(p.alcohol_100g || 0) * 5.6
  // Fibre and sweeteners give fewer calories than starch, so a little room is left below.
  if (Math.abs(sum - kcal) > Math.max(12, kcal * 0.18)) continue
  let name = p
    .product_name!.replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/\s*\(?\b\d+([.,]\d+)?\s?(g|kg|ml|l|oz|pcs?|grams?)\b\.?\)?/gi, '')
    .replace(/\(r\)|[®™"]/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, '')
  if (name.length < 3 || name.length > 70 || !/[a-z]{3}/i.test(name) || RUDE.test(name) || FOREIGN.test(name)) continue
  if (name === name.toUpperCase() || name === name.toLowerCase())
    name = name.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
  // Products that are sold all over Europe often carry a French or German name.
  if (!here && EUROPE.test(p.countries_en!) && !look(name)) continue
  if (!here && /[\u00a0-\u00ff]/.test(name.replace(/caf\u00e9|jalape\u00f1o|cr\u00e8me|saut\u00e9/gi, ''))) continue
  const brand = calm((p.brands!.split(',')[0] ?? '').replace(/[®™"]/g, '').replace(/&#39;/g, "'").trim())
  if (FOREIGN.test(brand) || RUDE.test(brand) || brand.length > 30) continue
  const full = brand && !slug(name).includes(slug(brand)) ? `${brand} ${name}` : name
  // Without a brand and only one word there is nothing to recognise.
  if (!brand && !name.includes(' ')) continue
  if (full.length > 80 || names.has(slug(full))) continue
  names.add(slug(full))
  const found = look(name) ?? look(`${p.main_category_en} ${p.pnns_groups_2}`.replace(/foods and beverages|beverages and/gi, ''))
  const serving = Number(p.serving_quantity)
  const pack = p.quantity!.match(/^\s*(\d+(?:[.,]\d+)?)\s?(g|ml)\b/i)
  const portions: [string, number][] = []
  if (serving >= 3 && serving <= 700) portions.push(['serving', r1(serving)])
  const packed = pack ? Number(pack[1]!.replace(',', '.')) : 0
  if (packed >= 5 && packed <= 700 && packed !== serving && packed !== 100) portions.push(['pack', packed])
  if (serving !== 100) portions.push(['100 g', 100])
  brands.push([`b-${p.code}`, full, code(found?.[1] ?? '🍽'), 'brands', v.map(r1) as Four, portions, here ? 'philippines' : ''])
  rank.set(`b-${p.code}`, (here ? 1e6 : 0) + Number(p.unique_scans_n || 0))
}
brands.sort((a, b) => rank.get(b[0])! - rank.get(a[0])!)

const all = [...dishes, ...brands, ...basics]
for (const f of all) if (!existsSync(`public/art/food/${f[2]}.webp`)) problems.push(`${f[1]}: no picture ${f[2]}`)
for (const f of all) if (f[0].length > 80 || f[1].length > 80) problems.push(`${f[0]}: the key is too long`)
if (new Set(all.map((f) => f[0])).size !== all.length) problems.push('A key is used twice')
if (problems.length) throw new Error(problems.slice(0, 40).join('\n'))
mkdirSync('public/food', { recursive: true })
writeFileSync('public/food/more.json', `[\n${all.map((f) => JSON.stringify(f)).join(',\n')}\n]\n`)
console.log(dishes.length, 'dishes,', brands.length, 'packaged foods,', basics.length, 'other foods.', all.length + short.length, 'in all')
