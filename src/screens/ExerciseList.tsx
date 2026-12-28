import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState, type ReactNode } from 'react'
import { useApp } from '../app-context.tsx'
import { alive } from '../data/repo.ts'
import type { Exercise } from '../data/types.ts'
import { NO_FILTER, searchExercises, type ExerciseFilter } from '../lib/search.ts'
import { DISCIPLINES } from '../lib/training.ts'
import { useExerciseIndex } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Check, Field, Select } from '../ui/Fields.tsx'
import { Picture, usePictures } from './Pictures.tsx'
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
  row: (e: Exercise, picture: ReactNode) => ReactNode
  recent?: string[]
}) {
  const { profile } = useApp()
  const index = useExerciseIndex()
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
  const recents = !filter.q && !filtered && recent ? recent.flatMap((id) => hits.find((h) => h.id === id) ?? []) : []
  return (
    <>
      <div className="filters">
        <Field label="Search by exercise, other name or muscle">
          <input type="search" value={filter.q} onChange={(e) => set({ q: e.target.value })} autoComplete="off" enterKeyHint="search" />
        </Field>
        <details open={filtered || undefined}>
          <summary>Filter by equipment, movement and discipline</summary>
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
            <Field label="Discipline">
              <Select
                value={filter.discipline}
                onChange={(discipline) => set({ discipline })}
                options={[['', 'Any'], ...Object.entries(DISCIPLINES)]}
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
            <button type="button" className="btn" onClick={() => set({ ...NO_FILTER, q: filter.q })}>
              Clear filters
            </button>
          )}
        </details>
      </div>
      {recents.length > 0 && (
        <>
          <h2 className="listhead">Recent</h2>
          <ul className="rows">
            {recents.map((e) => (
              <li key={e.id}>{row(e, <Picture of={picture(e.id)} />)}</li>
            ))}
          </ul>
          <h2 className="listhead">All exercises</h2>
        </>
      )}
      <p className="muted small" role="status">
        {index ? `${hits.length} ${hits.length === 1 ? 'exercise' : 'exercises'}` : 'Loading'}
      </p>
      <ul className="rows">
        {hits.slice(0, shown).map((e) => (
          <li key={e.id}>{row(e, <Picture of={picture(e.id)} />)}</li>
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

export const exerciseLine = (e: Exercise) => (
  <span className="grow">
    {e.name}
    <br />
    <span className="muted small">
      {capital(e.movement)}
      {e.equipment.length ? `, ${e.equipment.join(', ')}` : ', no equipment'}
      {e.user_id ? ', your own' : ''}
    </span>
  </span>
)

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
  const row = (e: Exercise, image?: ReactNode) => (
    <button type="button" className="row" onClick={() => onPick(e)}>
      {image}
      {exerciseLine(e)}
    </button>
  )
  return (
    <Dialog title={title} onClose={onClose} tall>
      {suggested && suggested.length > 0 && !filter.q && (
        <section>
          <h3>Same movement</h3>
          <ul className="rows">
            {suggested.slice(0, 6).map((e) => (
              <li key={e.id}>{row(e)}</li>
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
