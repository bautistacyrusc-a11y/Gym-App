import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { daysBetween, formatDate } from '../lib/dates.ts'

export interface ChartPoint {
  id: string
  date: string
  value: number
  text: string
  to: string
}

function ticks(min: number, max: number): number[] {
  const span = max - min || Math.abs(max) || 1
  const raw = span / 3
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}

/** One series over real time. Each point is a link to where the number came from. */
export function LineChart({ points, label, format }: { points: ChartPoint[]; label: string; format: (v: number) => string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(340)
  const [active, setActive] = useState<number | null>(null)
  const navigate = useNavigate()
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(Math.max(260, e!.contentRect.width)))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const height = 220
  const values = points.map((p) => p.value)
  const marks = ticks(Math.min(...values), Math.max(...values))
  const low = marks[0]!
  const high = marks.at(-1)! === low ? low + 1 : marks.at(-1)!
  const left = Math.max(...marks.map((m) => format(m).length)) * 7.4 + 12
  const right = 14
  const top = 12
  const bottom = 28
  const first = points[0]!.date
  const days = Math.max(1, daysBetween(first, points.at(-1)!.date))
  const same = points[0]!.date === points.at(-1)!.date
  const xs = points.map((p, i) =>
    points.length === 1
      ? (left + width - right) / 2
      : left + 6 + (same ? i / (points.length - 1) : daysBetween(first, p.date) / days) * (width - left - right - 12),
  )
  const y = (v: number) => top + (1 - (v - low) / (high - low)) * (height - top - bottom)
  const nearest = (clientX: number) => {
    const at = clientX - box.current!.getBoundingClientRect().left
    return xs.reduce((best, x, i) => (Math.abs(x - at) < Math.abs(xs[best]! - at) ? i : best), 0)
  }
  const shown = active === null ? null : points[active]
  return (
    <div className="chart" ref={box}>
      <p className="readout num" role="status">
        {shown ? `${formatDate(shown.date)}: ${shown.text}` : 'Select a point to see its date and set.'}
      </p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={`${label}, ${points.length} ${points.length === 1 ? 'point' : 'points'}. The same numbers are in the table below.`}
        onPointerMove={(e) => setActive(nearest(e.clientX))}
        onPointerLeave={() => setActive(null)}
        onClick={(e) => {
          if (!(e.target as Element).closest('a')) void navigate(points[nearest(e.clientX)]!.to)
        }}
      >
        {marks.map((m) => (
          <g key={m}>
            <line className="grid" x1={left} x2={width - right} y1={y(m)} y2={y(m)} />
            <text x={left - 8} y={y(m) + 4} textAnchor="end">
              {format(m)}
            </text>
          </g>
        ))}
        <text x={left} y={height - 6}>
          {formatDate(first)}
        </text>
        {!same && (
          <text x={width - right} y={height - 6} textAnchor="end">
            {formatDate(points.at(-1)!.date)}
          </text>
        )}
        {active !== null && <line className="cross" x1={xs[active]} x2={xs[active]} y1={top} y2={height - bottom} />}
        {points.length > 1 && (
          <polygon
            className="area"
            points={`${xs[0]},${height - bottom} ${points.map((p, i) => `${xs[i]},${y(p.value)}`).join(' ')} ${xs.at(-1)},${height - bottom}`}
          />
        )}
        <polyline className="line" points={points.map((p, i) => `${xs[i]},${y(p.value)}`).join(' ')} />
        {points.map((p, i) => (
          <a
            key={p.id}
            href={p.to}
            aria-label={`${formatDate(p.date)}: ${p.text}. Open`}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            onClick={(e) => {
              e.preventDefault()
              void navigate(p.to)
            }}
          >
            <rect
              className="dot"
              x={xs[i]! - (active === i ? 7 : 5)}
              y={y(p.value) - (active === i ? 7 : 5)}
              width={active === i ? 14 : 10}
              height={active === i ? 14 : 10}
            />
          </a>
        ))}
      </svg>
    </div>
  )
}

export function ChartTable({ points, heading }: { points: ChartPoint[]; heading: string }) {
  const navigate = useNavigate()
  return (
    <table className="data">
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col" className="num">
            {heading}
          </th>
        </tr>
      </thead>
      <tbody>
        {[...points].reverse().map((p) => (
          <tr key={p.id}>
            <th scope="row">
              <a
                href={p.to}
                onClick={(e) => {
                  e.preventDefault()
                  void navigate(p.to)
                }}
              >
                {formatDate(p.date)}
              </a>
            </th>
            <td className="num">{p.text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
