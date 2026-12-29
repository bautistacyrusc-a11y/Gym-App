import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { signInUrl } from '../lib/api.ts'
import { formatTimer } from '../lib/units.ts'
import { Icon } from '../ui/Icon.tsx'

interface Row {
  kg: string
  reps: string
  done: boolean
}
const LAST = [
  [60, 8],
  [60, 8],
  [60, 7],
] as const
const REST = 90_000
const clock = () => Date.now()
const start = (): Row[] => LAST.map(([kg, reps]) => ({ kg: String(kg), reps: String(reps), done: false }))
const number = (s: string) => (/^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.replace(',', '.')) : null)
const good = (r: Row) => (number(r.kg) ?? 0) > 0 && (number(r.kg) ?? 0) <= 1000 && /^[1-9]\d?$/.test(r.reps.trim())

/** Three sets to try. Nothing here is saved or sent. */
export function LogDemo({ known }: { known: boolean }) {
  const [rows, setRows] = useState(start)
  const [ends, setEnds] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    if (ends === null) return
    const tick = () => {
      setNow(Date.now())
      if (Date.now() >= ends) setEnds(null)
    }
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [ends])
  const next = rows.findIndex((r) => !r.done)
  const change = (i: number, patch: Partial<Row>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)))
  const tick = (i: number) => {
    const row = rows[i]!
    setProblem('')
    if (row.done) {
      change(i, { done: false })
      return setEnds(null)
    }
    if (!good(row)) return setProblem('Type a weight and a number of reps first.')
    change(i, { done: true })
    const left = rows.some((r, n) => n !== i && !r.done)
    setNow(clock())
    setEnds(left ? clock() + REST : null)
  }
  const total = rows.reduce((n, r) => n + (r.done ? (number(r.kg) ?? 0) * Number(r.reps) : 0), 0)
  return (
    <div className="site-panel">
      <h3>Bench press</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">Set</th>
            <th scope="col">Example</th>
            <th scope="col">kg</th>
            <th scope="col">Reps</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.done ? 'done' : i === next ? 'now' : undefined}>
              <th scope="row">{i + 1}</th>
              <td>
                {LAST[i]![0]} × {LAST[i]![1]}
              </td>
              {(['kg', 'reps'] as const).map((k) => (
                <td key={k}>
                  <input
                    aria-label={`Set ${i + 1}, ${k}`}
                    inputMode={k === 'kg' ? 'decimal' : 'numeric'}
                    value={r[k]}
                    maxLength={5}
                    readOnly={r.done}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => change(i, { [k]: e.target.value })}
                  />
                </td>
              ))}
              <td>
                <button type="button" className="site-tick" aria-pressed={r.done} aria-label={`Set ${i + 1} done`} onClick={() => tick(i)}>
                  <Icon name="check" size={26} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {problem && (
        <p className="note alert" role="alert">
          {problem}
        </p>
      )}
      <div className="site-rest">
        {next < 0 ? (
          <>
            <p role="status">
              <strong>All 3 sets done.</strong> You lifted {total.toLocaleString('en')} kg in total.
            </p>
            <button type="button" className="btn" onClick={() => setRows(start())}>
              Try again
            </button>
            {known ? (
              <Link className="btn primary" to="/">
                Open my log
              </Link>
            ) : (
              <a className="btn primary" href={signInUrl()}>
                Log my own sets
              </a>
            )}
          </>
        ) : ends !== null ? (
          <>
            <p>
              Rest <span className="site-clock">{formatTimer(Math.max(0, ends - now))}</span>
            </p>
            <button type="button" className="btn" onClick={() => setEnds(ends + 15_000)}>
              Add 15 seconds
            </button>
            <button type="button" className="btn" onClick={() => setEnds(null)}>
              Skip
            </button>
          </>
        ) : (
          <p>{next ? `Ready for set ${next + 1}.` : 'Change the numbers if you like, then tap the tick.'}</p>
        )}
      </div>
    </div>
  )
}
