type P = [number, number]
/** Triangles between flat points, by adding one point after the other (Bowyer and Watson). */
export function triangles(points: P[]): [number, number, number][] {
  const n = points.length
  const all: P[] = [...points, [-50, -50], [50, -50], [0, 80]]
  const turn = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const make = (a: number, b: number, c: number): [number, number, number] => (turn(all[a]!, all[b]!, all[c]!) > 0 ? [a, b, c] : [a, c, b])
  let list = [make(n, n + 1, n + 2)]
  for (let i = 0; i < n; i++) {
    const p = all[i]!
    const bad = list.filter((t) => {
      const [a, b, c] = t.map((k) => [all[k]![0] - p[0], all[k]![1] - p[1]]) as [P, P, P]
      const sq = (q: P) => q[0] * q[0] + q[1] * q[1]
      return sq(a) * (b[0] * c[1] - c[0] * b[1]) - sq(b) * (a[0] * c[1] - c[0] * a[1]) + sq(c) * (a[0] * b[1] - b[0] * a[1]) > 1e-14
    })
    const edges = new Map<string, P>()
    for (const t of bad)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [t[k]!, t[(k + 1) % 3]!]
        if (edges.has(`${b},${a}`)) edges.delete(`${b},${a}`)
        else edges.set(`${a},${b}`, [a, b])
      }
    const gone = new Set(bad)
    list = [...list.filter((t) => !gone.has(t)), ...[...edges.values()].map(([a, b]) => make(a, b, i))]
  }
  return list.filter((t) => t.every((k) => k < n))
}
