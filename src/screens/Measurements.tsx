import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive, create, remove, save } from '../data/repo.ts'
import type { Measurement } from '../data/types.ts'
import { formatDate, localDate } from '../lib/dates.ts'
import { groupBy } from '../lib/group.ts'
import { canonicalUnit, displayMeasure, inputUnit, MEASURES, measureLabel, toCanonical, UNIT_LABEL } from '../lib/measure.ts'
import { formatNumber } from '../lib/units.ts'
import { useUnits } from '../shell/hooks.ts'
import { BodyDialog } from './BodyCheck.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field, NumberInput, Select } from '../ui/Fields.tsx'

export function Measurements() {
  const { db, notify } = useApp()
  const units = useUnits()
  const [params, setParams] = useSearchParams()
  const [add, setAdd] = useState(false)
  const [body, setBody] = useState(false)
  const list = useLiveQuery(
    async () => alive(await db.measurements.toArray()).sort((a, b) => b.measured_at.localeCompare(a.measured_at)),
    [db],
  )
  if (!list) return null
  const open = list.find((m) => m.id === params.get('open'))
  const close = () => setParams({}, { replace: true })
  return (
    <>
      <section className="section">
        <p>Numbers you measure yourself. They are kept apart from logged sets and never estimated from training.</p>
        <div className="btns">
          <button type="button" className="btn primary" onClick={() => setAdd(true)}>
            Add measurement
          </button>
          <button type="button" className="btn" onClick={() => setBody(true)}>
            Body fat and BMI
          </button>
        </div>
      </section>
      {[...groupBy(list, (m) => m.kind)].map(([kind, rows]) => {
        const unit = inputUnit(kind, units.load)
        return (
          <section className="recs" key={kind}>
            <div className="split">
              <h2>{measureLabel(kind)}</h2>
              <Link className="btn" to={`/progress/trends?of=measure:${kind}`} aria-label={`Chart of ${measureLabel(kind)}`}>
                Chart
              </Link>
            </div>
            <ul className="rows">
              {rows.slice(0, 12).map((m) => (
                <li key={m.id}>
                  <button type="button" className="row" onClick={() => setParams({ open: m.id }, { replace: true })}>
                    <span className="grow">
                      {formatDate(m.local_date)}
                      {m.note && <span className="muted small block">{m.note}</span>}
                    </span>
                    <span className="num">
                      {formatNumber(displayMeasure(m, unit))} {UNIT_LABEL[unit]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {!list.length && <p className="empty muted">No measurements yet.</p>}
      {body && <BodyDialog onClose={() => setBody(false)} />}
      {(add || open) && (
        <Dialog
          title={open ? 'Edit measurement' : 'Add measurement'}
          onClose={() => {
            setAdd(false)
            close()
          }}
        >
          <MeasurementForm
            key={open?.id ?? 'new'}
            entry={open}
            onDone={(text) => {
              notify(text)
              setAdd(false)
              close()
            }}
          />
          {open && (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                void remove(db, [{ table: 'measurements', id: open.id }]).then((undo) => notify('Measurement deleted.', undo))
                close()
              }}
            >
              Delete
            </button>
          )}
        </Dialog>
      )}
    </>
  )
}

function MeasurementForm({ entry, onDone }: { entry?: Measurement; onDone: (text: string) => void }) {
  const { db, settings, today, notify } = useApp()
  const units = useUnits()
  const [kind, setKind] = useState(entry?.kind ?? 'body_weight')
  const unit = entry && entry.kind === kind ? entry.input_unit : inputUnit(kind, units.load)
  const [value, setValue] = useState<number | null>(entry?.input_value ?? null)
  const [date, setDate] = useState(entry?.local_date ?? today)
  const [note, setNote] = useState(entry?.note ?? '')
  const submit = async () => {
    if (value === null) return notify('Enter a value first.')
    // Noon keeps the entry on its own day in every timezone. A new entry for today keeps its time.
    const measured_at =
      entry && entry.local_date === date
        ? entry.measured_at
        : date === localDate(new Date(), settings.timezone)
          ? new Date().toISOString()
          : `${date}T12:00:00.000Z`
    const fields = {
      kind,
      value: toCanonical(value, unit),
      canonical_unit: canonicalUnit(kind),
      input_value: value,
      input_unit: unit,
      measured_at,
      local_date: date,
      note,
    }
    if (entry) await save(db, 'measurements', entry.id, fields)
    else await create(db, 'measurements', fields)
    onDone('Measurement saved.')
  }
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        void submit().catch((x: Error) => notify(x.message))
      }}
    >
      <Field label="What">
        <Select value={kind} onChange={setKind} options={Object.entries(MEASURES).map(([k, v]): [string, string] => [k, v.label])} />
      </Field>
      <div className="pair">
        <Field label={`Value, ${UNIT_LABEL[unit]}`}>
          <NumberInput value={value} max={10000} onChange={setValue} />
        </Field>
        <Field label="Date">
          <input type="date" value={date} max={today} required onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Note">
        <input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button className="btn primary">Save measurement</button>
    </form>
  )
}
