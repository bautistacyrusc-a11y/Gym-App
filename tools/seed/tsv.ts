import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const root = join(import.meta.dirname, '..', '..')

export function readTsv(name: string): Record<string, string>[] {
  const [head, ...lines] = readFileSync(join(root, 'data', name), 'utf8')
    .trimEnd()
    .split('\n')
  const keys = head!.split('\t')
  return lines.map((line, i) => {
    const cells = line.split('\t')
    if (cells.length !== keys.length) throw new Error(`${name}:${i + 2} has ${cells.length} cells, expected ${keys.length}`)
    return Object.fromEntries(keys.map((k, j) => [k, cells[j]!]))
  })
}

export const list = (s: string | undefined) =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
