import type { Muscle, MuscleRole, Role } from '../data/types.ts'

/** A selection is one muscle, or a whole group such as the biceps. */
export interface MuscleKey {
  muscleId?: string
  groupId?: string
}

/** The strongest role an exercise gives this muscle or group, or null when it is not involved. */
export function roleFor(roles: MuscleRole[], key: MuscleKey, muscles: Map<string, Muscle>): Role | null {
  let best: Role | null = null
  const group = key.groupId ?? (key.muscleId ? muscles.get(key.muscleId)?.group_id : null)
  for (const r of roles) {
    const hit = key.muscleId
      ? r.muscle_id === key.muscleId || (r.group_id !== null && r.group_id === group)
      : // A muscle without separate heads, such as the latissimus dorsi, stands for its own group.
        r.group_id === group || r.muscle_id === group || (r.muscle_id !== null && muscles.get(r.muscle_id)?.group_id === group)
    if (!hit) continue
    if (r.role === 'primary') return 'primary'
    best = 'assisting'
  }
  return best
}

/** Expands roles to single muscles for highlighting. Primary wins when both apply. */
export function expandRoles(roles: MuscleRole[], muscles: Muscle[]): Map<string, Role> {
  const out = new Map<string, Role>()
  for (const role of ['assisting', 'primary'] as const)
    for (const r of roles) {
      if (r.role !== role) continue
      for (const m of muscles) if (m.id === r.muscle_id || (r.group_id && m.group_id === r.group_id)) out.set(m.id, role)
    }
  return out
}

export interface SetCount {
  direct: number
  indirect: number
}
/**
 * Each exercise's working sets count once per role: twelve sets of bench press are twelve direct
 * chest sets, not thirty-six across three heads. Direct and indirect sets are never added up.
 */
export function countSets(entries: { roles: MuscleRole[]; working: number }[], key: MuscleKey, muscles: Map<string, Muscle>): SetCount {
  const out = { direct: 0, indirect: 0 }
  for (const e of entries) {
    const role = roleFor(e.roles, key, muscles)
    if (role === 'primary') out.direct += e.working
    else if (role === 'assisting') out.indirect += e.working
  }
  return out
}
