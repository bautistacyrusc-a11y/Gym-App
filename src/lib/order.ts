import type { LoadedExercise } from '../data/queries.ts'

export interface Step {
  exerciseId: string
  setId: string
  /** False inside a superset or circuit round, where the next exercise follows without rest. */
  restAfter: boolean
}

/** Execution order: neighbours that share a group key run round by round, everything else in sequence. */
export function executionOrder(exercises: LoadedExercise[]): Step[] {
  const out: Step[] = []
  for (let i = 0; i < exercises.length;) {
    const key = exercises[i]!.exercise.group_key
    let j = i + 1
    while (key && j < exercises.length && exercises[j]!.exercise.group_key === key) j++
    const block = exercises.slice(i, j)
    // Warm-ups come first, then the rounds.
    for (const e of block)
      for (const s of e.sets)
        if (block.length > 1 && s.kind === 'warmup') out.push({ exerciseId: e.exercise.id, setId: s.id, restAfter: true })
    const lanes = block.map((e) => ({ id: e.exercise.id, sets: block.length > 1 ? e.sets.filter((s) => s.kind !== 'warmup') : e.sets }))
    const rounds = Math.max(0, ...lanes.map((l) => l.sets.length))
    for (let r = 0; r < rounds; r++) {
      const round = lanes.filter((l) => l.sets[r])
      round.forEach((l, k) => {
        const next = l.sets[r + 1]
        // A drop follows its set straight away.
        const rest = k === round.length - 1 && next?.kind !== 'drop'
        out.push({ exerciseId: l.id, setId: l.sets[r]!.id, restAfter: rest })
      })
    }
    i = j
  }
  return out
}

export function nextOpen(steps: Step[], exercises: LoadedExercise[], afterSetId?: string): Step | null {
  const open = new Set(exercises.flatMap((e) => e.sets.filter((s) => s.status === 'planned').map((s) => s.id)))
  const at = afterSetId ? steps.findIndex((s) => s.setId === afterSetId) : -1
  return steps.slice(at + 1).find((s) => open.has(s.setId)) ?? steps.find((s) => open.has(s.setId)) ?? null
}
