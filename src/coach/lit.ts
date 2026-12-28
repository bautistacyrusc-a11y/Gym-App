import type { Muscle, Role } from '../data/types.ts'

export type Lit = Map<string, Role>

/** What lights up for muscles with roles. Muscles of the foot are inside the shoes, so they light the shoes. */
export function litOf(roles: Map<string, Role>, muscles: Pick<Muscle, 'id' | 'region'>[], side: 'left' | 'right' | null = null) {
  const lit: Lit = new Map()
  let foot: Role | undefined
  for (const m of muscles) {
    const role = roles.get(m.id)
    if (!role) continue
    for (const s of ['left', 'right', 'midline']) if (!side || s === side || s === 'midline') lit.set(`${m.id}|${s}`, role)
    if (m.region === 'foot' && foot !== 'primary') foot = role
  }
  return { lit, foot }
}
