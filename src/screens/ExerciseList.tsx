import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState, type ReactNode } from 'react'
import { useApp } from '../app-context.tsx'
import { alive } from '../data/repo.ts'
import type { Exercise } from '../data/types.ts'
import { NO_FILTER, searchExercises, type ExerciseFilter } from '../lib/search.ts'
import { PARTS } from '../lib/parts.ts'
import { STYLES } from '../lib/training.ts'
import { useExerciseIndex } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Check, Field, Select } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { partArt, PartTiles, MoveCard, usePictures, useWho } from './Pictures.tsx'
import { ExerciseForm } from './ExerciseForm.tsx'

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const PAGE = 60

export function ExerciseSearch({
  filter,
  onFilter,
  row,
  recent,
}: {
  filter: ExerciseFilter
  onFilter: (f: ExerciseFilter) => void
  /** Wraps the picture and the name in what a tap should do. */
  row: (e: Exercise, card: ReactNode) => ReactNode
  recent?: string[]
}) {
  const { profile } = useApp()
  const index = useExerciseIndex()
  const who = useWho()
  const picture = usePictures()
  const [shown, setShown] = useState(PAGE)
  const options = useMemo(() => {
    const all = (index ?? []).map((i) => i.exercise)
    const list = (v: string[]): [string, string][] => [...new Set(v)].sort().map((x) => [x, capital(x)])
    return { equipment: list(all.flatMap((e) => e.equipment)), movement: list(all.map((e) => e.movement)) }
  }, [index])
  const hits = useMemo(() => (index ? searchExercises(index, filter) : []), [index, filter])
  const set = (p: Partial<ExerciseFilter>) => {
    setShown(PAGE)
    onFilter({ ...filter, ...p })
  }
  const filtered = Boolean(filter.equipment || filter.movement || filter.discipline || filter.available)
  const part = PARTS.find((p) => p.id === filter.part)
  const recents = !filter.q && !filtered && !part && recent ? recent.flatMap((id) => hits.find((h) => h.id === id) ?? []) : []
  const card = (e: Exercise) => <MoveCard of={picture(e)} name={e.name} note={needs(e)} />
  return (
    <>
      <div className="filters">
        <Field label="Search exercises">
          <input type="search" value={filter.q} onChange={(e) => set({ q: e.target.value })} autoComplete="off" enterKeyHint="search" />
        </Field>
        <details open={filtered || undefined}>
          <summary>More filters</summary>
          <div className="pair">
            <Field label="Equipment">
              <Select
                value={filter.equipment}
                onChange={(equipment) => set({ equipment })}
                options={[['', 'Any'], ['none', 'None needed'], ...options.equipment]}
              />
            </Field>
            <Field label="Movement">
              <Select value={filter.movement} onChange={(movement) => set({ movement })} options={[['', 'Any'], ...options.movement]} />
            </Field>
            <Field label="Style">
              <Select
                value={filter.discipline}
                onChange={(discipline) => set({ discipline })}
                options={[['', 'Any'], ...Object.entries(STYLES)]}
              />
            </Field>
          </div>
          {profile.equipment.length > 0 && (
            <Check
              label="Only with my equipment"
              checked={filter.available !== null}
              onChange={(on) => set({ available: on ? profile.equipment : null })}
            />
          )}
          {filtered && (
            <button type="button" className="btn" onClick={() => set({ ...NO_FILTER, q: filter.q, part: filter.part })}>
              Clear filters
            </button>
          )}
        </details>
      </div>
      {part ? (
        <div className="chosen">
          <img src={partArt(part, who)} alt="" width="52" height="52" />
          <h2>{part.name}</h2>
          <button type="button" className="btn" onClick={() => set({ part: '' })}>
            <Icon name="back" size={18} /> All
          </button>
        </div>
      ) : (
        !filter.q &&
        !filtered && (
          <>
            <h2 className="listhead">What do you want to train?</h2>
            <PartTiles onPick={(p) => set({ part: p.id })} />
          </>
        )
      )}
      {recents.length > 0 && (
        <>
          <h2 className="listhead">Recent</h2>
          <ul className="grid">
            {recents.map((e) => (
              <li key={e.id}>{row(e, card(e))}</li>
            ))}
          </ul>
          <h2 className="listhead">All exercises</h2>
        </>
      )}
      <p className="muted small" role="status">
        {index ? `${hits.length} ${hits.length === 1 ? 'exercise' : 'exercises'}` : 'Loading'}
      </p>
      <ul className="grid">
        {hits.slice(0, shown).map((e) => (
          <li key={e.id}>{row(e, card(e))}</li>
        ))}
      </ul>
      {hits.length > shown && (
        <button type="button" className="btn" onClick={() => setShown(shown + PAGE)}>
          Show more
        </button>
      )}
      {index && hits.length === 0 && <p className="empty">Nothing matches. Try fewer words or clear the filters.</p>}
    </>
  )
}

const needs = (e: Exercise) => `${e.equipment.length ? capital(e.equipment.join(', ')) : 'No equipment'}${e.user_id ? ', your own' : ''}`

export function ExercisePicker({
  title,
  onPick,
  onClose,
  suggested,
}: {
  title: string
  onPick: (e: Exercise) => void
  onClose: () => void
  suggested?: Exercise[]
}) {
  const { db } = useApp()
  const picture = usePictures()
  const [filter, setFilter] = useState(NO_FILTER)
  const [creating, setCreating] = useState(false)
  const recent = useLiveQuery(async () => {
    const rows = alive(await db.workout_exercises.toArray()).sort((a, b) => b.created_at.localeCompare(a.created_at))
    return [...new Set(rows.flatMap((r) => r.exercise_id ?? []))].slice(0, 6)
  }, [db])
  if (creating)
    return (
      <Dialog title="New exercise" onClose={() => setCreating(false)}>
        <ExerciseForm
          initialName={filter.q}
          onSaved={(id) => {
            void db.exercises.get(id).then((e) => e && onPick(e))
          }}
        />
      </Dialog>
    )
  const row = (e: Exercise, card: ReactNode) => (
    <button type="button" className="card" onClick={() => onPick(e)}>
      {card}
    </button>
  )
  return (
    <Dialog title={title} onClose={onClose} tall>
      {suggested && suggested.length > 0 && !filter.q && (
        <section>
          <h3>Similar exercises</h3>
          <ul className="grid">
            {suggested.slice(0, 6).map((e) => (
              <li key={e.id}>{row(e, <MoveCard of={picture(e)} name={e.name} note={needs(e)} />)}</li>
            ))}
          </ul>
        </section>
      )}
      <ExerciseSearch filter={filter} onFilter={setFilter} row={row} recent={recent} />
      <button type="button" className="btn" onClick={() => setCreating(true)}>
        Create your own exercise
      </button>
    </Dialog>
  )
}
