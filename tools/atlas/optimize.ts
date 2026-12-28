/**
 * Compresses the raw GLB files, writes the manifest and the coverage inventory.
 * Meshes are never merged or shared, so every muscle keeps its own selectable boundary.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { readTsv, root } from '../seed/tsv.ts'

const work = resolve(process.argv[process.argv.indexOf('--work') + 1] ?? '.atlas-work')
const publicDir = join(root, 'public', 'atlas')
mkdirSync(publicDir, { recursive: true })
await MeshoptEncoder.ready
await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

const report = JSON.parse(readFileSync(join(work, 'report.json'), 'utf8'))
if (report.problems.length) throw new Error(`mapping problems:\n${report.problems.join('\n')}`)

const COPYRIGHT =
  'CC BY-SA 4.0. Z-Anatomy (Gauthier Kervyn; FBX by Lluis Vinent), derived from BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 JP. Adapted for Gym log.'

for (const old of readdirSync(publicDir)) if (old.endsWith('.glb')) rmSync(join(publicDir, old))
const files: Record<string, object> = {}
for (const level of ['lite', 'full']) {
  const doc = await io.read(join(work, `atlas-${level}.raw.glb`))
  doc.getRoot().getAsset().copyright = COPYRIGHT
  await doc.transform(
    weld(),
    prune({ keepAttributes: true, keepExtras: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }),
  )
  const bytes = await io.writeBinary(doc)
  const sha = createHash('sha256').update(bytes).digest('hex')
  const name = `atlas-${level}.${sha.slice(0, 10)}.glb`
  writeFileSync(join(publicDir, name), bytes)
  files[level] = { file: name, bytes: bytes.byteLength, sha256: sha, ...report.levels[level] }
  console.log(level, name, `${(bytes.byteLength / 1e6).toFixed(2)} MB`)
}

const manifest = {
  title: 'Full-body muscle atlas',
  license: { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  redistribution:
    'You may copy and adapt these model files, including commercially, if you keep the attribution, state your changes and share adaptations under CC BY-SA 4.0 or a compatible license. The license covers the atlas assets, not the application code.',
  sources: [
    {
      name: 'Z-Anatomy PC, FBX models',
      author: 'Lluís Vinent Juanico, from models by Gauthier Kervyn (Z-Anatomy)',
      url: 'https://github.com/LluisV/Z-Anatomy/tree/PC-Version',
      version: '6c7f9016bd5899ac8edafd31b9900c151df42ed6',
      license: 'CC BY-SA 4.0',
      files: ['MuscularSystem100.fbx', 'SkeletalSystem100.fbx'],
    },
    {
      name: 'Z-Anatomy, the libre 3D atlas of anatomy',
      author: 'Gauthier Kervyn, Marcin Zielinski',
      url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy',
      version: '4a317a3b751835be3f4dcbc5550d3b7cd2cb8e97',
      license: 'CC BY-SA 4.0',
    },
    {
      name: 'BodyParts3D',
      author: 'Kousaku Okubo, The Database Center for Life Science',
      url: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html',
      license: 'CC BY-SA 2.1 Japan',
    },
    {
      name: 'Cranial Nerves and Foramina',
      author: 'University of Dundee, CAHID',
      note: 'Listed by Z-Anatomy as a reference or adapted model for the skull.',
      license: 'CC BY 4.0',
    },
  ],
  modifications: [
    'Selected skeletal muscles, four tendinous structures and the skeleton. Left out fascia, bursae, tendon sheaths, labels, nerves, vessels and organs.',
    'Left out the ear ossicles, because Z-Anatomy credits an inner-ear model under a non-commercial license.',
    'Welded vertices and simplified each structure on its own at two detail levels.',
    'Replaced materials with one neutral tone and a lighter tone for tendon.',
    'Renamed nodes to stable ids. No structure was moved, reshaped by hand or scaled.',
    'Quantized and compressed with meshopt.',
  ],
  counts: report.counts,
  levels: files,
  previews: { front: 'front.webp', back: 'back.webp' },
}
writeFileSync(join(publicDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')

// Coverage inventory -------------------------------------------------------------------------
interface Entry {
  id: string
  side: string
  source: string[]
  source_triangles: number
  full: { triangles: number; p95_mm: number; max_mm: number }
  lite: { triangles: number; p95_mm: number; max_mm: number }
}
const entries: Entry[] = report.structures
const docs = join(root, 'docs', 'atlas')
mkdirSync(docs, { recursive: true })
writeFileSync(join(docs, 'validation.json'), JSON.stringify(report, null, 1) + '\n')
const muscles = readTsv('muscles.tsv')
const worst = (l: 'full' | 'lite') => Math.max(...entries.map((e) => e[l].p95_mm)).toFixed(1)
const layers = ['', 'superficial', 'intermediate', 'deep']
const md = [
  '# Atlas coverage inventory',
  '',
  'Generated by `npm run atlas:optimize`. Mapping, laterality and duplicate checks run in `build_atlas.py`, which stops on any problem.',
  '',
  `- ${report.counts.muscle_ids} structures with stable ids, ${report.counts.selectable_meshes} selectable meshes (left, right or midline).`,
  `- Largest 95th-percentile distance from source surface after simplification: ${worst('full')} mm at full detail, ${worst('lite')} mm at mobile detail.`,
  ...report.source_name_fixes.map((f: string) => `- Source naming fix: ${f}.`),
  '',
  '## Missing or grouped structures',
  '',
  '| Structure | Region | Status |',
  '| --- | --- | --- |',
  ...readTsv('muscles-missing.tsv').map((m) => `| ${m.anatomical} | ${m.region} | ${m.note} |`),
  '',
  '## Included structures',
  '',
  '| Id | Anatomical name | Region | Layer | Sides | Source mesh | Triangles source / full / mobile | p95 mm full / mobile |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...muscles.map((m) => {
    const e = entries.filter((x) => x.id === m.id)
    const f = e[0]!
    return `| ${m.id} | ${m.anatomical} | ${m.region} | ${layers[Number(m.layer)]} | ${e.map((x) => x.side).join(', ')} | ${m.source} | ${f.source_triangles} / ${f.full.triangles} / ${f.lite.triangles} | ${f.full.p95_mm} / ${f.lite.p95_mm} |`
  }),
  '',
  '## Source meshes left out on purpose',
  '',
  ...Object.entries(report.excluded_source_meshes).map(([n, why]) => `- ${n}: ${why}`),
  '',
]
writeFileSync(join(docs, 'coverage.md'), md.join('\n'))

// Reference views and the source comparison sheet, once render_compare.py has run ---------------
if (existsSync(join(work, 'compare.json'))) {
  for (const view of ['front', 'back'])
    await sharp(join(work, `${view}.png`))
      .webp({ quality: 82 })
      .toFile(join(publicDir, `${view}.webp`))
  const tiles = ['front', 'left', 'back'].flatMap((view) => ['source', 'full', 'lite'].map((level) => `cmp-${level}-${view}.png`))
  const { width, height } = await sharp(join(work, tiles[0]!)).metadata()
  await sharp({ create: { width: width * tiles.length, height, channels: 3, background: '#F8F8F5' } })
    .composite(await Promise.all(tiles.map(async (t, i) => ({ input: await sharp(join(work, t)).toBuffer(), left: i * width, top: 0 }))))
    .jpeg({ quality: 82 })
    .toFile(join(docs, 'source-comparison.jpg'))
  writeFileSync(join(docs, 'source-comparison.json'), readFileSync(join(work, 'compare.json')))
}
