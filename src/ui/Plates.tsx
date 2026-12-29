import { BAR, platesFor } from '../lib/weights.ts'
import { formatNumber, type LoadUnit } from '../lib/units.ts'

/** What goes on each end of a straight bar, in words. */
export function platesText(kg: number, unit: LoadUnit): string {
  const plates = platesFor(kg, unit)
  if (!plates) return ''
  return plates.length ? `${plates.map((p) => formatNumber(p)).join(' + ')} on each side` : 'Only the bar'
}

/**
 * The bar as it should look when it is loaded. Without a weight that fits it is an empty bar of the same height,
 * so typing a weight never moves the row under someone's finger.
 */
export function Plates({ kg, unit }: { kg: number | null; unit: LoadUnit }) {
  const plates = kg === null ? null : platesFor(kg, unit)
  const side = (mirror: boolean) => (
    <span className="side-plates">
      {(mirror ? [...(plates ?? [])].reverse() : (plates ?? [])).map((p, i) => (
        <i key={i} style={{ height: `${26 + 38 * Math.sqrt(p / (unit === 'kg' ? 25 : 45))}px` }}>
          {formatNumber(p)}
        </i>
      ))}
    </span>
  )
  return (
    <figure className="plates">
      <div aria-hidden="true">
        {side(true)}
        <span className="bar" />
        {side(false)}
      </div>
      <figcaption>
        <strong>{plates ? platesText(kg!, unit) : kg === null ? 'Type the weight' : 'No plates fit'}</strong>
        <span className="muted small">
          {' '}
          with a {BAR[unit]} {unit} bar
        </span>
      </figcaption>
    </figure>
  )
}
