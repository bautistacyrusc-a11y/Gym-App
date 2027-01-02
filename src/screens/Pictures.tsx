import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { useApp } from '../app-context.tsx'
import art from '../atlas/art.json'
import stills from '../coach/stills.json'
import type { Exercise, MuscleRole } from '../data/types.ts'
import type { Who } from '../coach/figure.ts'
import { PARTS, partOf, type Part } from '../lib/parts.ts'
import { Icon } from '../ui/Icon.tsx'
import { useNumbers } from './useMe.ts'

const drawn = new Set<string>(art)
const moves = new Map<string, string>(Object.entries(stills))

/** The person chosen to show the exercises. */
export function useWho(): Who {
  const { settings, mine } = useApp()
  if (mine.on) return mine.who
  return settings.coach === 'woman' ? 'woman' : 'man'
}

/** A still of the person doing a catalog exercise. Exercises people make themselves have none. */
export const stillOf = (e: { name: string; user_id?: string | null }, who: Who): string | null => {
  const file = e.user_id ? undefined : moves.get(e.name)
  return file ? `/art/moves/${who}/${file}.webp` : null
}

/** The picture that shows the main muscle of an exercise, when there is one. */
export function useMuscleArt() {
  const { muscleMap } = useApp()
  return useCallback(
    (roles: Pick<MuscleRole, 'muscle_id' | 'group_id' | 'role'>[]) => {
      for (const r of roles) {
        if (r.role !== 'primary') continue
        const key = r.group_id ?? muscleMap.get(r.muscle_id ?? '')?.group_id ?? r.muscle_id
        if (key && drawn.has(key)) return `/art/muscles/${key}.webp`
      }
      return null
    },
    [muscleMap],
  )
}

export function usePictures(): (e: Pick<Exercise, 'id' | 'name' | 'user_id'>) => string | null {
  const { db } = useApp()
  const who = useWho()
  const artOf = useMuscleArt()
  const links = useLiveQuery(() => db.exercise_muscles.toArray(), [db])
  const by = useMemo(() => {
    const roles = new Map<string, NonNullable<typeof links>>()
    for (const l of links ?? []) if (!l.deleted_at) roles.set(l.exercise_id, [...(roles.get(l.exercise_id) ?? []), l])
    return new Map([...roles].map(([id, r]) => [id, artOf(r as unknown as MuscleRole[])]))
  }, [links, artOf])
  return useCallback((e) => stillOf(e, who) ?? by.get(e.id) ?? null, [by, who])
}

/** Decorative: the exercise name next to it says the same. */
export function Picture({ of }: { of: string | null }) {
  return (
    <span className="pic" aria-hidden="true">
      {of ? <img src={of} alt="" width="56" height="56" loading="lazy" /> : <Icon name="train" />}
    </span>
  )
}

export function RolePicture({ name, roles }: { name: string; roles: MuscleRole[] }) {
  const artOf = useMuscleArt()
  const who = useWho()
  return <Picture of={stillOf({ name }, who) ?? artOf(roles)} />
}

export const partArt = (p: Part, who: Who) => `/art/parts/${who}/${p.id}.webp`

/** The parts of the body as pictures to choose from. */
export function PartTiles({ chosen, onPick }: { chosen?: string; onPick: (p: Part) => void }) {
  const who = useWho()
  return (
    <ul className="tiles">
      {PARTS.map((p) => (
        <li key={p.id}>
          <button type="button" className="tile" aria-pressed={chosen === p.id} onClick={() => onPick(p)}>
            <img src={partArt(p, who)} alt="" width="72" height="72" loading="lazy" />
            <span>{p.name}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Which parts of the body a list of exercises trains most, the most frequent first. */
export function useParts(): (exerciseIds: string[]) => Part[] {
  const { db, muscleMap } = useApp()
  const links = useLiveQuery(() => db.exercise_muscles.toArray(), [db])
  return useCallback(
    (ids) => {
      const count = new Map<Part, number>()
      for (const id of ids) {
        const parts = new Set<Part>()
        for (const l of links ?? []) {
          if (l.exercise_id !== id || l.deleted_at || l.role !== 'primary') continue
          const part = partOf(l.group_id ?? muscleMap.get(l.muscle_id ?? '')?.group_id ?? l.muscle_id)
          if (part) parts.add(part)
        }
        for (const p of parts) count.set(p, (count.get(p) ?? 0) + 1)
      }
      return [...count].sort((a, b) => b[1] - a[1]).map(([p]) => p)
    },
    [links, muscleMap],
  )
}

/** A larger still. The triangle says that it moves when opened. */
export function Shot({ of, play }: { of: string | null; play?: boolean }) {
  return (
    <span className="shot" aria-hidden="true">
      {of ? <img src={of} alt="" width="160" height="160" loading="lazy" /> : <Icon name="train" size={30} />}
      {play && (
        <i>
          <Icon name="play" size={14} />
        </i>
      )}
    </span>
  )
}

export function RoleShot({ name, roles, play }: { name: string; roles: MuscleRole[]; play?: boolean }) {
  const artOf = useMuscleArt()
  const who = useWho()
  return <Shot of={stillOf({ name }, who) ?? artOf(roles)} play={play} />
}

/** An exercise as a picture with its name, for a grid. Goes inside a link or a button. */
export const MoveCard = ({ of, name, note }: { of: string | null; name: string; note?: string }) => (
  <>
    <Shot of={of} />
    <span className="name">{name}</span>
    {note && <span className="muted small">{note}</span>}
  </>
)

/** Man, woman or the own body. The first two are kept with the settings, the own body only on this device. */
export function WhoSwitch() {
  const { settings, updateSettings, mine, updateMine } = useApp()
  const navigate = useNavigate()
  const known = useNumbers()
  const who = mine.on ? 'me' : settings.coach === 'woman' ? 'woman' : 'man'
  const pick = (w: 'man' | 'woman' | 'me') => {
    if (w !== 'me') return void Promise.all([updateSettings({ coach: w }), mine.on && updateMine({ on: false })])
    if (!known?.kg || !known.height || !mine.made) return void navigate('/me')
    void updateMine({ on: true })
  }
  return (
    <>
      <div className="faces two three" role="group" aria-label="Model">
        {(['man', 'woman', 'me'] as const).map((w) => (
          <button type="button" key={w} aria-pressed={who === w} onClick={() => pick(w)}>
            {{ man: 'Man', woman: 'Woman', me: 'Me' }[w]}
          </button>
        ))}
      </div>
      {mine.on && (
        <p className="tip small mine">
          <Link to="/me">Change my 3D body</Link>
        </p>
      )}
    </>
  )
}
