import { useLiveQuery } from 'dexie-react-hooks'
import { lazy, Suspense, useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import type { AtlasScene, AtlasView, Show, Side, Snap } from '../atlas/scene.ts'
import { rolesOf } from '../data/queries.ts'
import { alive } from '../data/repo.ts'
import type { Exercise, Muscle, MuscleGroup, MuscleRole, Role } from '../data/types.ts'
import { addDays, formatDate } from '../lib/dates.ts'
import { groupBy } from '../lib/group.ts'
import { HEAT, HEAT_COLORS, heatOf, type Heat } from '../lib/heat.ts'
import { countSets, expandRoles, roleFor, type MuscleKey } from '../lib/muscles.ts'
import { commonFirst } from '../lib/common.ts'
import { PARTS, partOf } from '../lib/parts.ts'
import { workByPart } from '../lib/plus.ts'
import { plain } from '../lib/search.ts'
import { formatSet, isWorking } from '../lib/training.ts'
import { Page } from '../shell/Page.tsx'
import { useLog, useUnits } from '../shell/hooks.ts'
import { Catch } from '../ui/Catch.tsx'
import { Field, Select } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { PlusRow } from './Plus.tsx'
import { capital } from './ExerciseList.tsx'
import { useShownMe } from './useMe.ts'
import { MoveCard, PartTiles, usePictures, useWho, WhoSwitch } from './Pictures.tsx'

const load = () => import('../atlas/Viewer.tsx')
const SHOWS: [Show, string][] = [
  ['both', 'Both'],
  ['body', 'Body'],
  ['fat', 'Fat'],
  ['muscles', 'Muscles'],
]
const LAYERS = ['', 'Superficial', 'Intermediate', 'Deep']

/** Layers and hidden muscles stay as they were while you visit an exercise and come back. */
const kept = { show: 'both' as Show, depth: 1, hidden: new Set<string>(), isolate: false, heat: false }

export function Anatomy() {
  const { db, muscles, muscleMap, groups, settings, plus } = useApp()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const group = groups.find((g) => g.id === params.get('g'))
  // A muscle without separate heads has no group of its own.
  const muscle = muscleMap.get(params.get('m') ?? (group ? '' : (params.get('g') ?? '')))
  const side = (['left', 'right'].includes(params.get('side') ?? '') ? params.get('side') : null) as Side | null
  const exerciseId = params.get('ex') ?? ''
  const exercise = useLiveQuery(async () => {
    const e = exerciseId ? await db.exercises.get(exerciseId) : undefined
    return e ? { e, roles: await rolesOf(db, e.id) } : null
  }, [db, exerciseId])

  const [show, setShow] = useState(kept.show)
  const [depth, setDepth] = useState(kept.depth)
  const [hidden, setHidden] = useState(kept.hidden)
  const [isolate, setIsolate] = useState(kept.isolate)
  const [heating, setHeating] = useState(kept.heat && plus.has)
  const heat = useHeat(heating)
  const scene = useRef<AtlasScene | null>(null)
  const [facing, setFacing] = useState<Snap | null>(params.has('m') || params.has('g') ? null : 'front')
  const calm = settings.reduce_motion || matchMedia('(prefers-reduced-motion: reduce)').matches

  const select = useCallback(
    (next: { m?: string; g?: string; ex?: string; side?: string | null }, focus: boolean) => {
      const p = new URLSearchParams()
      for (const k of ['m', 'g', 'ex', 'side'] as const) if (next[k]) p.set(k, next[k]!)
      setParams(p, { replace: true })
      // The scene reads the new selection on the next render.
      if (!focus) return
      setFacing(null)
      setTimeout(() => scene.current?.focus(), 60)
    },
    [setParams],
  )

  const ids = useMemo(
    () => (muscle ? [muscle.id] : group ? muscles.filter((m) => m.group_id === group.id).map((m) => m.id) : []),
    [muscle, group, muscles],
  )
  const roles = useMemo(() => (exercise ? expandRoles(exercise.roles, muscles) : new Map<string, Role>()), [exercise, muscles])
  const dark = useDark(settings.theme)
  const who = useWho()
  const me = useShownMe()
  const view = useMemo<AtlasView>(
    () => ({
      who,
      me,
      // The colours are on the muscles, so only those are shown.
      show: heating ? 'muscles' : show,
      heat: heating ? heat?.levels : undefined,
      selected: new Set(ids),
      side,
      roles,
      dark,
      ...(plus.has ? { depth, hidden, isolate } : { depth: 1, hidden: new Set<string>(), isolate: false }),
    }),
    [who, me, show, ids, side, roles, depth, hidden, isolate, dark, plus.has, heating, heat],
  )
  const change = (p: Partial<typeof kept>) => {
    Object.assign(kept, p)
    if (p.heat !== undefined) setHeating(p.heat)
    if (p.show) setShow(p.show)
    if (p.depth !== undefined) setDepth(p.depth)
    if (p.hidden) setHidden(p.hidden)
    if (p.isolate !== undefined) setIsolate(p.isolate)
  }
  const turned = useCallback(() => setFacing(null), [])
  const focusable = ids.length > 0 || roles.size > 0
  return (
    <Page title="Muscles" wide>
      <div className="atlas">
        <div className="stage">
          <div className="faces shows" role="group" aria-label="Show">
            {SHOWS.map(([k, label]) => (
              <button type="button" key={k} aria-pressed={!heating && show === k} onClick={() => change({ show: k, heat: false })}>
                {label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={heating}
              onClick={() => (plus.has ? change({ heat: !heating }) : void navigate('/plus/workload'))}
            >
              My week
            </button>
          </div>
          <Stage
            onTurn={turned}
            onFace={setFacing}
            view={view}
            scene={scene}
            calm={calm}
            onPick={(m, s) => (m ? select({ m, side: s === 'midline' ? null : s }, false) : select({}, false))}
          >
            <button
              type="button"
              className="btn around"
              onClick={() => {
                const next = facing === 'back' ? 'front' : 'back'
                setFacing(next)
                scene.current?.home(next)
              }}
            >
              <Icon name="turn" /> Turn around
            </button>
          </Stage>
          {heating && <HeatKey dark={dark} />}
          {!heating && show !== 'muscles' && <WhoSwitch />}
          <p className="muted small tip">Tap a muscle. Drag to turn the body.</p>
          {!heating && show === 'fat' && (
            <p className="muted small">
              An illustration. A layer of fat lies under the skin of every body. How thick it is differs from person to person, and it is
              not measured here.
            </p>
          )}
        </div>
        <div>
          {heating && heat && <HeatList heat={heat} dark={dark} onPick={(g) => select({ g }, true)} />}
          {exercise && <ExercisePanel exercise={exercise.e} roles={exercise.roles} onSelect={select} />}
          {(muscle || group) && (
            <MusclePanel
              key={muscle?.id ?? group!.id}
              muscle={muscle}
              group={muscle ? groups.find((g) => g.id === muscle.group_id) : group}
              whole={!muscle}
              side={side}
              onSelect={select}
            />
          )}
          <section className="section">
            <h2>What do you want to train?</h2>
            <PartTiles
              chosen={partOf(muscle?.group_id ?? muscle?.id ?? group?.id)?.id}
              onPick={(p) => {
                select({ g: p.groups[0] }, true)
                scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
              }}
            />
          </section>
          <details className="section extra">
            <summary>More ways to look</summary>
            <div className="faces" role="group" aria-label="Turn the body to">
              {(['front', 'back', 'left', 'right'] as const).map((v) => (
                <button
                  type="button"
                  key={v}
                  aria-pressed={facing === v}
                  onClick={() => {
                    setFacing(v)
                    scene.current?.home(v)
                  }}
                >
                  {capital(v)}
                </button>
              ))}
            </div>
            <div className="tools" role="group" aria-label="View">
              <button type="button" className="btn" onClick={() => scene.current?.zoom(0.7)}>
                Zoom in
              </button>
              <button type="button" className="btn" onClick={() => scene.current?.zoom(1.4)}>
                Zoom out
              </button>
              <button type="button" className="btn" onClick={() => (turned(), scene.current?.orbit(-30))}>
                Turn left
              </button>
              <button type="button" className="btn" onClick={() => (turned(), scene.current?.orbit(30))}>
                Turn right
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  change({ depth: 1, hidden: new Set(), isolate: false })
                  setFacing('front')
                  scene.current?.home('front')
                }}
              >
                Reset
              </button>
            </div>
            {!plus.has && <PlusRow feature="atlas">See the deep layers</PlusRow>}
            <div className="layers" hidden={!plus.has || show === 'body' || show === 'fat'}>
              <Field label="Muscle layers">
                <Select
                  value={String(depth)}
                  onChange={(v) => change({ depth: Number(v) })}
                  options={{ '1': 'All muscles', '2': 'Without the superficial layer', '3': 'Deep layer only' }}
                />
              </Field>
              <div className="btns">
                <button
                  type="button"
                  className="btn"
                  aria-pressed={isolate}
                  disabled={!focusable && !isolate}
                  onClick={() => change({ isolate: !isolate })}
                >
                  Isolate
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={!ids.length}
                  onClick={() => {
                    change({ hidden: new Set([...hidden, ...ids]) })
                    select({}, false)
                  }}
                >
                  Hide
                </button>
                <button type="button" className="btn" disabled={!hidden.size} onClick={() => change({ hidden: new Set() })}>
                  Restore{hidden.size ? ` ${hidden.size}` : ''}
                </button>
              </div>
            </div>
          </details>
          <details className="section extra">
            <summary>All muscles by name</summary>
            <MuscleIndex selected={new Set(ids)} onSelect={(next) => select(next, true)} />
          </details>
        </div>
      </div>
    </Page>
  )
}

/** Working sets of the last seven days that name a muscle as the main one. */
function useHeat(on: boolean) {
  const { muscles, muscleMap, today } = useApp()
  const log = useLog()
  return useMemo(() => {
    if (!on || !log) return null
    const entries = log
      .filter((l) => l.workout.local_date > addDays(today, -7) && l.workout.local_date <= today)
      .map((l) => ({ roles: l.exercise.muscles as unknown as MuscleRole[], working: l.sets.filter(isWorking).length }))
    const levels = new Map<string, Heat>()
    for (const m of muscles) {
      const level = heatOf(countSets(entries, { muscleId: m.id }, muscleMap).direct)
      if (level) levels.set(m.id, level)
    }
    const parts = workByPart(entries, muscleMap)
      .map((p) => ({ part: PARTS.find((x) => x.id === p.id)!, sets: p.primary, helped: p.assisting }))
      .sort((a, b) => b.sets - a.sets)
    return { levels, parts }
  }, [on, log, muscles, muscleMap, today])
}

function HeatKey({ dark }: { dark: boolean }) {
  const colors = HEAT_COLORS[dark ? 'dark' : 'light']
  return (
    <ul className="heatkey" aria-label="What the colours mean">
      <li>
        <i style={{ background: dark ? '#8b9596' : '#cfd6d6' }} />
        <span>
          None<small>No sets</small>
        </span>
      </li>
      {([1, 2, 3] as const).map((n) => (
        <li key={n}>
          <i style={{ background: colors[n] }} />
          <span>
            {HEAT[n].name}
            <small>{HEAT[n].text}</small>
          </span>
        </li>
      ))}
    </ul>
  )
}

const count = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`
function HeatList({
  heat,
  dark,
  onPick,
}: {
  heat: NonNullable<ReturnType<typeof useHeat>>
  dark: boolean
  onPick: (group: string) => void
}) {
  const colors = HEAT_COLORS[dark ? 'dark' : 'light']
  const some = heat.parts.some((p) => p.sets)
  return (
    <section className="section" aria-labelledby="myweek">
      <h2 id="myweek">My last 7 days</h2>
      {!some && <p>No finished workouts in the last 7 days. Your muscles get their colour after the next one.</p>}
      {some && (
        <ul className="heatlist">
          {heat.parts.map(({ part, sets, helped }) => {
            const level = heatOf(sets)
            return (
              <li key={part.id}>
                <button type="button" className="btn" onClick={() => onPick(part.groups[0])}>
                  <i style={{ background: level ? colors[level] : undefined }} aria-hidden="true" />
                  <span>
                    {part.name}
                    <small>{sets || !helped ? count(sets) : `Helped in ${count(helped)}`}</small>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p className="muted small">
        Counts working sets for which a muscle is the main one. Warm-ups are left out. It shows what you logged, not how recovered you are.
      </p>
    </section>
  )
}

function useDark(theme: string) {
  // The provider has already resolved "system" on the root element.
  return theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
}

const saver = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true

function Stage({
  view,
  scene,
  calm,
  onPick,
  onTurn,
  onFace,
  children,
}: {
  view: AtlasView
  scene: React.RefObject<AtlasScene | null>
  calm: boolean
  onPick: (m: string | null, s: Side | null) => void
  onTurn: () => void
  onFace: (side: Snap) => void
  children: ReactNode
}) {
  const { muscles, settings } = useApp()
  const [failure, setFailure] = useState<string | null>(null)
  const [wait, setWait] = useState(saver)
  const [attempt, setAttempt] = useState(0)
  const [Viewer, setViewer] = useState(() => lazy(load))
  const detail = useMemo(() => {
    if (settings.atlas_detail !== 'auto') return settings.atlas_detail as 'lite' | 'full'
    const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
    return matchMedia('(pointer: coarse)').matches || innerWidth < 900 || memory < 4 ? 'lite' : 'full'
  }, [settings.atlas_detail])
  const fail = useCallback((message: string) => setFailure(message), [])
  if (failure)
    return (
      <div className="fallback">
        <p role="alert">{failure} The index and your log still work.</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setFailure(null)
            setAttempt(attempt + 1)
            setViewer(() => lazy(load))
          }}
        >
          Try the 3D model again
        </button>
        <div className="refs">
          <figure>
            <img src="/atlas/front.webp" alt="Reference drawing of the muscles from the front" width="460" height="920" />
            <figcaption>Front</figcaption>
          </figure>
          <figure>
            <img src="/atlas/back.webp" alt="Reference drawing of the muscles from the back" width="460" height="920" />
            <figcaption>Back</figcaption>
          </figure>
        </div>
      </div>
    )
  if (wait)
    return (
      <div className="view">
        <div className="load">
          <p>Your device is saving data. The model is a {detail === 'lite' ? '2' : '3.5'} MB download.</p>
          <button type="button" className="btn primary" onClick={() => setWait(false)}>
            Load the 3D model
          </button>
        </div>
      </div>
    )
  return (
    <div className="view">
      <Catch onError={() => fail('The 3D viewer could not be downloaded.')} key={attempt}>
        <Suspense
          fallback={
            <div className="load" role="status">
              <p>Loading the viewer</p>
            </div>
          }
        >
          <Viewer
            view={view}
            detail={detail}
            muscles={muscles}
            calm={calm}
            sceneRef={scene}
            onPick={onPick}
            onFail={fail}
            onTurn={onTurn}
            onFace={onFace}
          />
        </Suspense>
      </Catch>
      {children}
    </div>
  )
}

function ExercisePanel({
  exercise,
  roles,
  onSelect,
}: {
  exercise: Exercise
  roles: MuscleRole[]
  onSelect: (n: { m?: string; g?: string; ex?: string }, focus: boolean) => void
}) {
  const { muscleMap, groups } = useApp()
  const list = (role: Role) =>
    roles
      .filter((r) => r.role === role)
      .map((r) => ({
        key: `${r.group_id}${r.muscle_id}`,
        name: r.group_id ? groups.find((g) => g.id === r.group_id)?.common_name : muscleMap.get(r.muscle_id ?? '')?.common_name,
        next: r.group_id ? { g: r.group_id } : { m: r.muscle_id! },
      }))
  return (
    <section className="section">
      <div className="split">
        <h2>{exercise.name}</h2>
        <button type="button" className="btn" onClick={() => onSelect({}, false)}>
          Clear
        </button>
      </div>
      <p className="legend">
        <span>
          <i className="k-primary" />
          Works most
        </span>
        <span>
          <i className="k-assisting" />
          Also helps
        </span>
      </p>
      {(['primary', 'assisting'] as const).map((role) => (
        <div key={role}>
          <h3>{role === 'primary' ? 'Works most' : 'Also helps'}</h3>
          <ul className="inline">
            {list(role).map((r) => (
              <li key={r.key}>
                <button type="button" className="btn quiet" onClick={() => onSelect(r.next, true)}>
                  {r.name}
                </button>
              </li>
            ))}
            {!list(role).length && <li>None listed</li>}
          </ul>
        </div>
      ))}
      <Link className="btn primary" to={`/train/library/${exercise.id}`}>
        <Icon name="play" size={18} /> How to do it
      </Link>
      <p className="muted small">The colours show which muscles take part. They do not say how strongly.</p>
    </section>
  )
}

function MusclePanel({
  muscle,
  group,
  whole,
  side,
  onSelect,
}: {
  muscle?: Muscle
  group?: MuscleGroup
  whole: boolean
  side: Side | null
  onSelect: (n: { m?: string; g?: string; side?: string | null }, focus: boolean) => void
}) {
  const { db, muscles, muscleMap, today } = useApp()
  const units = useUnits()
  const log = useLog()
  const picture = usePictures()
  const [all, setAll] = useState(false)
  const about = whole ? group! : muscle!
  const key = useMemo<MuscleKey>(() => (whole ? { groupId: group!.id } : { muscleId: muscle!.id }), [whole, group, muscle])
  const related = useLiveQuery(async () => {
    const by = groupBy(alive(await db.exercise_muscles.toArray()), (l) => l.exercise_id)
    const rows: { exercise: Exercise; role: Role }[] = []
    for (const exercise of alive(await db.exercises.toArray())) {
      const role = roleFor((by.get(exercise.id) ?? []) as unknown as MuscleRole[], key, muscleMap)
      if (role) rows.push({ exercise, role })
    }
    return rows.sort((a, b) => Number(b.role === 'primary') - Number(a.role === 'primary') || commonFirst(a.exercise, b.exercise))
  }, [db, key, muscleMap])
  const involved = useMemo(
    () =>
      (log ?? []).flatMap((l) => {
        const role = roleFor(l.exercise.muscles as unknown as MuscleRole[], key, muscleMap)
        const working = l.sets.filter(isWorking)
        return role && working.length ? [{ ...l, role, working }] : []
      }),
    [log, key, muscleMap],
  )
  const week = countSets(
    involved
      .filter((i) => i.workout.local_date > addDays(today, -7))
      .map((i) => ({ roles: i.exercise.muscles as unknown as MuscleRole[], working: i.working.length })),
    key,
    muscleMap,
  )
  const paired = whole || (muscle!.sides.includes('left') && muscle!.sides.includes('right'))
  const heads = group ? muscles.filter((m) => m.group_id === group.id) : []
  const shown = all ? related : related?.slice(0, 6)
  const at = whole ? { g: group!.id } : { m: muscle!.id }
  return (
    <section className="section" aria-label="Selected muscle">
      <div className="split">
        <h2>{side ? `${capital(side)} ${about.common_name.charAt(0).toLowerCase()}${about.common_name.slice(1)}` : about.common_name}</h2>
        <button type="button" className="btn" onClick={() => onSelect({}, false)}>
          Clear
        </button>
      </div>
      <p>{about.function}</p>
      <h3>Exercises for it</h3>
      {related && !related.length && <p>No exercise in the library trains this directly. It is shown for reference.</p>}
      <ul className="grid">
        {shown?.map(({ exercise, role }) => (
          <li key={exercise.id}>
            <Link className="card" to={`/train/library/${exercise.id}`}>
              <MoveCard of={picture(exercise)} name={exercise.name} note={role === 'primary' ? undefined : 'Also helps'} />
            </Link>
          </li>
        ))}
      </ul>
      {related && related.length > shown!.length && (
        <button type="button" className="btn" onClick={() => setAll(true)}>
          Show all {related.length}
        </button>
      )}
      <p className="count">
        <b className="direct">{week.direct}</b> {week.direct === 1 ? 'set' : 'sets'} for it in the last 7 days
      </p>
      <details>
        <summary>More about this muscle</summary>
        <p className="muted">
          {about.anatomical_name}
          {!whole && `. ${LAYERS[muscle!.layer]} layer`}
          {!whole && muscle!.tissue === 'connective' && '. Tendinous structure, not a muscle'}.{' '}
          {capital(((whole ? heads[0] : muscle)?.region ?? '').replaceAll('_', ' '))}.
        </p>
        {paired && (
          <Field label="Side" hint="Left and right are the body's own, as in anatomy.">
            <Select
              value={side ?? ''}
              onChange={(s) => onSelect({ ...at, side: s || null }, true)}
              options={{ '': 'Both sides', left: 'Left', right: 'Right' }}
            />
          </Field>
        )}
        {!whole && group && heads.length > 1 && (
          <button type="button" className="btn" onClick={() => onSelect({ g: group.id }, true)}>
            Show all of {group.common_name.toLowerCase()}
          </button>
        )}
        {whole && heads.length > 1 && (
          <div>
            <h3>Parts</h3>
            <ul className="inline">
              {heads.map((h) => (
                <li key={h.id}>
                  <button type="button" className="btn quiet" onClick={() => onSelect({ m: h.id }, true)}>
                    {h.common_name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p>
          It also helped in {week.indirect} other {week.indirect === 1 ? 'set' : 'sets'} in the last 7 days. Warm-ups are left out, and
          neither number shows growth or recovery.
        </p>
      </details>
      {involved.length > 0 && (
        <>
          <h3>Your last sets</h3>
          <ul className="rows">
            {involved
              .slice(-4)
              .reverse()
              .map((i) => (
                <li key={i.exercise.id}>
                  <Link className="row" to={`/progress/workout/${i.workout.id}`}>
                    <span className="grow">
                      {i.exercise.exercise_name}
                      <span className="muted small block">
                        {formatDate(i.workout.local_date)}
                        {i.role === 'primary' ? '' : ', it helped'}
                      </span>
                    </span>
                    <span className="num end small">
                      {i.working
                        .slice(0, 4)
                        .map((s) => formatSet(s, i.exercise.tracking, units, true))
                        .join(', ')}
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  )
}

function MuscleIndex({ selected, onSelect }: { selected: Set<string>; onSelect: (n: { m?: string; g?: string }) => void }) {
  const { muscles, groups } = useApp()
  const [q, setQ] = useState('')
  const words = plain(q).split(' ').filter(Boolean)
  const hit = (...names: string[]) => words.every((w) => plain(names.join(' ')).includes(w))
  const groupName = useMemo(() => new Map(groups.map((g) => [g.id, `${g.common_name} ${g.anatomical_name}`])), [groups])
  const found = words.length ? muscles.filter((m) => hit(m.common_name, m.anatomical_name, groupName.get(m.group_id ?? '') ?? '')) : muscles
  const foundGroups = words.length ? groups.filter((g) => hit(g.common_name, g.anatomical_name)) : []
  const item = (m: Muscle) => (
    <li key={m.id}>
      <button type="button" className="row" aria-pressed={selected.has(m.id)} onClick={() => onSelect({ m: m.id })}>
        <span className="grow">
          {m.common_name}
          {m.common_name !== m.anatomical_name && <span className="muted small block">{m.anatomical_name}</span>}
        </span>
        <span className="muted small">{LAYERS[m.layer]}</span>
      </button>
    </li>
  )
  return (
    <section className="section" aria-label="Muscle index">
      <Field label="Search muscles">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </Field>
      {words.length > 0 ? (
        <>
          <p className="muted small" role="status">
            {found.length + foundGroups.length} found
          </p>
          <ul className="rows">
            {foundGroups.map((g) => (
              <li key={g.id}>
                <button type="button" className="row" onClick={() => onSelect({ g: g.id })}>
                  <span className="grow">
                    {g.common_name}, all parts
                    <span className="muted small block">{g.anatomical_name}</span>
                  </span>
                </button>
              </li>
            ))}
            {found.map(item)}
          </ul>
        </>
      ) : (
        [...groupBy(muscles, (m) => m.region)].map(([region, list]) => (
          <details key={region}>
            <summary>
              {capital(region.replaceAll('_', ' '))} ({list.length})
            </summary>
            <ul className="rows">{list.map(item)}</ul>
          </details>
        ))
      )}
    </section>
  )
}
