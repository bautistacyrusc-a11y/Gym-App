/**
 * The five icons of the main bar, drawn as one set on a 24 pixel grid.
 * An outline while the tab is closed, a solid shape with cut-out details while it is open.
 */
const R = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1-${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1-${r}-${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r}-${r}z`

interface Shape {
  /** The outer form: a line when closed, filled when open. */
  body: string
  /** Lines inside the form. They are cut out of it when it is open. */
  detail?: string
  /** Always filled, and cut out when open. */
  mark?: string
  /** Lines outside the form, the same in both states. */
  extra?: string
  turn?: string
}
const SHAPES = {
  // A calendar page, ticked off with the V of the logo.
  today: { body: R(3.5, 5, 17, 15.5, 4), detail: 'M8 12.2l3.2 4.3 5.3-7.3', extra: 'M8 2.6v3.6M16 2.6v3.6' },
  // A loaded dumbbell, tilted as if it is being picked up.
  train: {
    body: `${R(5, 5.5, 4.4, 13, 1.8)}${R(14.6, 5.5, 4.4, 13, 1.8)}`,
    extra: 'M9.4 12h5.2M1.8 9.8v4.4M1.8 12H5M22.2 9.8v4.4M22.2 12H19',
    turn: 'rotate(-35 12 12)',
  },
  // One clip on the screen, with the edges of the one before and the one after.
  clips: {
    body: R(5.6, 3, 12.8, 18, 3.6),
    mark: 'M10.2 8.9v6.2a.6.6 0 0 0 .9.5l4.9-3.1a.6.6 0 0 0 0-1l-4.9-3.1a.6.6 0 0 0-.9.5z',
    extra: 'M2 7.5v9M22 7.5v9',
  },
  // A flexed arm, with the lines at the elbow and under the biceps.
  muscles: {
    body: 'M7.4 2.8h3.2a2 2 0 0 1 2 2v1.7a1.9 1.9 0 0 1-1.9 1.9H9.5c-.3 1.7-.3 3 .1 4.3 1.2-2 3-3 5-3 2.9 0 4.3 2 7.1 2.8v7.2c-2.9 1.1-6 1.5-9.5 1.5H7c-3 0-4.5-1.6-4.3-4.4.2-4 .7-7.7 1.7-11.2.5-1.7 1.4-2.8 3-2.8z',
    detail: 'M9.6 12.7c.1 1.6-.5 2.8-1.7 3.5M13.2 16.3c1.8.9 3.8.7 5.3-.6',
  },
  // Bars that go up, and an arrow that follows them.
  progress: {
    body: `${R(3.5, 15, 4, 6, 1.3)}${R(10, 11.5, 4, 9.5, 1.3)}${R(16.5, 8.5, 4, 12.5, 1.3)}`,
    extra: 'M3.5 10.3C7.7 9.8 11.3 7.3 14 3.5M10.5 3.1l3.7-.1.5 3.7',
  },
} satisfies Record<string, Shape>

export function TabIcon({ name, open }: { name: keyof typeof SHAPES; open: boolean }) {
  const { body, detail, mark, extra, turn }: Shape = SHAPES[name]
  const cut = `cut-${name}`
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-open={open || undefined}
    >
      {open && (detail || mark) && (
        <mask id={cut} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <path fill="#fff" stroke="none" d="M0 0h24v24H0z" />
          {detail && <path stroke="#000" strokeWidth="1.9" d={detail} />}
          {mark && <path fill="#000" stroke="none" d={mark} />}
        </mask>
      )}
      <g transform={turn}>
        <path d={body} fill={open ? 'currentColor' : undefined} mask={open && (detail || mark) ? `url(#${cut})` : undefined} />
        {!open && detail && <path d={detail} />}
        {!open && mark && <path d={mark} fill="currentColor" stroke="none" />}
        {extra && <path d={extra} />}
      </g>
    </svg>
  )
}
