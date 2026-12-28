import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useApp } from '../app-context.tsx'
import { alive, createMany, draft, create, remove, save } from '../data/repo.ts'
import type { Exercise, ExerciseMuscle, LoadBasis, Role, Tracking } from '../data/types.ts'
import { BASIS_LABEL, DISCIPLINES, TRACKING } from '../lib/training.ts'
import { Field, Select } from '../ui/Fields.tsx'

const MOVEMENTS = [
  'squat',
  'hinge',
  'lunge',
  'horizontal press',
  'vertical press',
  'horizontal pull',
  'vertical pull',
  'carry',
  'olympic lift',
  'trunk stability',
  'conditioning',
  'mobility',
  'other',
]
const BASES: Partial<Record<Tracking, LoadBasis[]>> = {
  load_reps: ['total', 'per_hand'],
  bodyweight_reps: ['added', 'assisted'],
  hold: ['added', 'total', 'per_hand', 'assisted', 'none'],
  carry: ['per_hand', 'total'],
  event_load: ['total', 'per_hand'],
  attempt: ['total'],
  rounds: ['total', 'per_hand', 'none'],
}
const words = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

type Pick = { key: string; role: Role }

/** Custom exercises only. History keeps its own copy, so later edits never change logged sessions. */
export function ExerciseForm({
  exercise,
  initialName = '',
  onSaved,
}: {
  exercise?: Exercise
  initialName?: string
  onSaved: (id: string) => void
}) {
  const { db } = useApp()
  const links = useLiveQuery(
    async () => (exercise ? alive(await db.exercise_muscles.where('exercise_id').equals(exercise.id).toArray()) : []),
    [db, exercise],
  )
  if (!links) return null
  return <Form exercise={exercise} initialName={initialName} links={links} onSaved={onSaved} />
}

function Form({
  exercise,
  initialName,
  links,
  onSaved,
}: {
  exercise?: Exercise
  initialName: string
  links: ExerciseMuscle[]
  onSaved: (id: string) => void
}) {
  const { db, groups, muscles, notify } = useApp()
  const [name, setName] = useState(exercise?.name ?? initialName)
  const [aliases, setAliases] = useState(exercise?.aliases.join(', ') ?? '')
  const [discipline, setDiscipline] = useState(exercise?.discipline ?? 'strength')
  const [movement, setMovement] = useState(exercise?.movement ?? 'other')
  const [equipment, setEquipment] = useState(exercise?.equipment.join(', ') ?? '')
  const [tracking, setTracking] = useState<Tracking>((exercise?.tracking as Tracking) ?? 'load_reps')
  const [basis, setBasis] = useState<LoadBasis>((exercise?.load_basis as LoadBasis) ?? 'total')
  const [implement, setImplement] = useState(exercise?.implement ?? '')
  const [instructions, setInstructions] = useState(exercise?.instructions ?? '')
  const [picked, setPicked] = useState<Pick[]>(
    links.map((l) => ({ key: l.group_id ? `g:${l.group_id}` : `m:${l.muscle_id}`, role: l.role as Role })),
  )
  const bases = BASES[tracking] ?? ['none']
  const effective = bases.includes(basis) ? basis : bases[0]!
  const choices: [string, string][] = [
    ...groups.map((g): [string, string] => [`g:${g.id}`, `${g.common_name} (whole ${g.anatomical_name})`]),
    ...muscles
      .filter((m) => m.tissue === 'muscle' && !m.group_id)
      .map((m): [string, string] => [
        `m:${m.id}`,
        m.common_name === m.anatomical_name ? m.common_name : `${m.common_name} (${m.anatomical_name})`,
      ]),
  ].sort((a, b) => a[1].localeCompare(b[1])) as [string, string][]
  const label = (key: string) =>
    key.startsWith('g:')
      ? (groups.find((g) => g.id === key.slice(2))?.common_name ?? key)
      : (muscles.find((m) => m.id === key.slice(2))?.common_name ?? key)

  const submit = async () => {
    const fields = {
      name: name.trim(),
      aliases: words(aliases),
      discipline,
      movement,
      equipment: words(equipment.toLowerCase()),
      tracking,
      load_basis: effective,
      implement: implement.trim(),
      instructions: instructions.trim(),
    }
    let id = exercise?.id
    if (id) await save(db, 'exercises', id, fields)
    else id = (await create(db, 'exercises', fields)).id
    await remove(
      db,
      links.map((l) => ({ table: 'exercise_muscles' as const, id: l.id })),
    )
    await createMany(
      db,
      'exercise_muscles',
      picked.map((p) =>
        draft(db, 'exercise_muscles', {
          exercise_id: id,
          role: p.role,
          group_id: p.key.startsWith('g:') ? p.key.slice(2) : null,
          muscle_id: p.key.startsWith('m:') ? p.key.slice(2) : null,
        }),
      ),
    )
    notify('Exercise saved.')
    onSaved(id)
  }
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void submit().catch((x: Error) => notify(x.message))
      }}
    >
      <Field label="Name">
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
      </Field>
      <Field label="How it is measured">
        <Select
          value={tracking}
          onChange={setTracking}
          options={Object.entries(TRACKING).map(([k, v]): [string, string] => [k, v.label])}
        />
      </Field>
      {bases.length > 1 && (
        <Field label="What the load means">
          <Select value={effective} onChange={setBasis} options={bases.map((b): [string, string] => [b, BASIS_LABEL[b]])} />
        </Field>
      )}
      <div className="pair">
        <Field label="Discipline">
          <Select value={discipline} onChange={setDiscipline} options={DISCIPLINES} />
        </Field>
        <Field label="Movement">
          <Select
            value={movement}
            onChange={setMovement}
            options={[...new Set([...MOVEMENTS, movement])].map((m): [string, string] => [m, m])}
          />
        </Field>
      </div>
      <Field label="Equipment" hint="Separate with commas. Leave empty for none.">
        <input value={equipment} onChange={(e) => setEquipment(e.target.value)} />
      </Field>
      <Field label="Implement" hint="For example axle, log or sandbag. Records with different implements stay separate.">
        <input value={implement} onChange={(e) => setImplement(e.target.value)} maxLength={60} />
      </Field>
      <fieldset className="form">
        <legend>Muscles</legend>
        {picked.map((p, i) => (
          <div className="split" key={p.key}>
            <span>{label(p.key)}</span>
            <span className="btns">
              <Select
                aria-label={`Role of ${label(p.key)}`}
                value={p.role}
                onChange={(role) => setPicked(picked.map((x, j) => (i === j ? { ...x, role } : x)))}
                options={{ primary: 'Primary', assisting: 'Assisting' }}
                style={{ width: 'auto' }}
              />
              <button type="button" className="btn" onClick={() => setPicked(picked.filter((_, j) => i !== j))}>
                Remove
              </button>
            </span>
          </div>
        ))}
        <Select
          aria-label="Add a muscle"
          value=""
          onChange={(key) => key && setPicked([...picked, { key, role: picked.length ? 'assisting' : 'primary' }])}
          options={[['', 'Add a muscle'], ...choices.filter(([k]) => !picked.some((p) => p.key === k))]}
        />
      </fieldset>
      <Field label="Other names" hint="Separate with commas.">
        <input value={aliases} onChange={(e) => setAliases(e.target.value)} />
      </Field>
      <Field label="Instructions">
        <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={2000} />
      </Field>
      <button className="btn primary">Save exercise</button>
    </form>
  )
}
