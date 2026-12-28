/** Checks the shipped model files against the muscle list and the manifest. Fails on any mismatch. */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readTsv } from '../seed/tsv.ts'

const manifest = JSON.parse(readFileSync('public/atlas/manifest.json', 'utf8')) as {
  levels: Record<string, { file: string; bytes: number; sha256: string }>
}
const muscles = readTsv('muscles.tsv')
const problems: string[] = []
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

const perLevel: Set<string>[] = []
for (const [level, l] of Object.entries(manifest.levels)) {
  const path = `public/atlas/${l.file}`
  const bytes = readFileSync(path)
  if (bytes.length !== l.bytes) problems.push(`${level}: size differs from the manifest`)
  if (createHash('sha256').update(bytes).digest('hex') !== l.sha256) problems.push(`${level}: checksum differs from the manifest`)
  const doc = await io.read(path)
  const seen = new Set<string>()
  let skeleton = 0
  for (const node of doc.getRoot().listNodes()) {
    const extras = { ...node.getExtras(), ...node.getMesh()?.getExtras() } as { muscle?: string; side?: string; kind?: string }
    if (!node.getMesh()) continue
    if (extras.kind === 'skeleton') {
      skeleton++
      continue
    }
    const key = `${extras.muscle}/${extras.side}`
    if (!extras.muscle || !extras.side) problems.push(`${level}: ${node.getName()} has no muscle id or side`)
    if (seen.has(key)) problems.push(`${level}: ${key} appears twice`)
    seen.add(key)
    for (const p of node.getMesh()!.listPrimitives())
      if (!p.getAttribute('COLOR_0')) problems.push(`${level}: ${key} lost its tissue color`)
  }
  if (skeleton !== 1) problems.push(`${level}: expected one skeleton, found ${skeleton}`)
  const ids = new Set([...seen].map((k) => k.split('/')[0]))
  for (const m of muscles) if (!ids.has(m.id!)) problems.push(`${level}: ${m.id} is missing`)
  for (const id of ids) if (!muscles.some((m) => m.id === id)) problems.push(`${level}: ${id} is not in data/muscles.tsv`)
  for (const id of ids) {
    const sides = ['left', 'right', 'midline'].filter((s) => seen.has(`${id}/${s}`)).join('+')
    if (sides !== 'left+right' && sides !== 'midline') problems.push(`${level}: ${id} has sides ${sides || 'none'}`)
  }
  perLevel.push(seen)
  console.log(`${level}: ${seen.size} selectable structures, ${ids.size} ids, ${(bytes.length / 1e6).toFixed(2)} MB`)
}
if (perLevel[0] && perLevel[1] && [...perLevel[0]].some((k) => !perLevel[1]!.has(k))) problems.push('the two detail levels differ')
for (const p of problems) console.error(p)
if (problems.length) process.exit(1)
console.log('Atlas files match the muscle list and the manifest.')
