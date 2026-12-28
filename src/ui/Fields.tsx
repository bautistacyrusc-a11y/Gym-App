import { useId, useState, type ReactNode, type SelectHTMLAttributes } from 'react'
import { formatClock, formatNumber, parseDuration, parseNumber } from '../lib/units.ts'

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

type NumberMode = 'decimal' | 'integer' | 'time'
const parse = (mode: NumberMode, text: string) => {
  if (mode === 'time') return parseDuration(text)
  const n = parseNumber(text)
  return n !== null && mode === 'integer' && !Number.isInteger(n) ? null : n
}
const show = (mode: NumberMode, v: number | null) => (v === null ? '' : mode === 'time' ? formatClock(v) : formatNumber(v, 3))

/**
 * Keeps the typed text while focused, so "82." or a comma is never rewritten under the cursor.
 * Reports every valid change at once: a tap on Done always sees the latest number.
 */
export function NumberInput({
  value,
  onChange,
  mode = 'decimal',
  label,
  max,
  id,
  placeholder,
}: {
  value: number | null
  onChange: (v: number | null) => void
  mode?: NumberMode
  label?: string
  max?: number
  id?: string
  placeholder?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? show(mode, value)
  const parsed = parse(mode, text)
  const invalid = text.trim() !== '' && (parsed === null || (max !== undefined && parsed > max))
  return (
    <input
      id={id}
      type="text"
      inputMode={mode === 'integer' ? 'numeric' : mode === 'time' ? 'text' : 'decimal'}
      autoComplete="off"
      enterKeyHint="done"
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      value={text}
      onFocus={(e) => {
        setDraft(show(mode, value))
        e.currentTarget.select()
      }}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        const t = e.target.value
        setDraft(t)
        if (t.trim() === '') return onChange(null)
        const n = parse(mode, t)
        if (n !== null && (max === undefined || n <= max)) onChange(n)
      }}
    />
  )
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  ...rest
}: { value: T; options: Record<string, string> | [string, string][]; onChange: (v: T) => void } & Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'onChange' | 'value'
>) {
  const list = Array.isArray(options) ? options : Object.entries(options)
  return (
    <select {...rest} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {list.map(([k, label]) => (
        <option key={k} value={k}>
          {label}
        </option>
      ))}
    </select>
  )
}

export function Check({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div>
      <label className="check">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint ? id : undefined} />
        <span>{label}</span>
      </label>
      {hint && (
        <p className="muted small" id={id}>
          {hint}
        </p>
      )}
    </div>
  )
}

export function CheckGroup({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string
  options: [string, string][]
  value: string[]
  onChange: (v: string[]) => void
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="checks">
        {options.map(([k, label]) => (
          <label className="check" key={k}>
            <input
              type="checkbox"
              checked={value.includes(k)}
              onChange={(e) => onChange(e.target.checked ? [...value, k] : value.filter((v) => v !== k))}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * Text that is saved on every change to a store that answers a moment later. The box keeps its own
 * copy while it is focused, so fast typing and the cursor are never disturbed.
 */
export function DraftText({
  value,
  onChange,
  lines,
  ...rest
}: {
  value: string
  onChange: (v: string) => void
  lines?: boolean
  maxLength?: number
  'aria-label'?: string
  placeholder?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const props = {
    ...rest,
    value: draft ?? value,
    onFocus: () => setDraft(value),
    onBlur: () => setDraft(null),
    onChange: (e: { target: { value: string } }) => {
      setDraft(e.target.value)
      onChange(e.target.value)
    },
  }
  return lines ? <textarea {...props} /> : <input {...props} />
}
