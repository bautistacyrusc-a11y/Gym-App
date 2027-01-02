/** Calendar dates are plain yyyy-mm-dd strings in the user's own timezone. */
export function localDate(at: Date | string | number, timezone: string): string {
  const date = new Date(at)
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}
export const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

const utc = (d: string) => new Date(`${d}T00:00:00Z`)
export function addDays(date: string, days: number): string {
  const d = utc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export const weekday = (date: string) => utc(date).getUTCDay()
export const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000)
export const startOfWeek = (date: string, weekStart: number) => addDays(date, -((weekday(date) - weekStart + 7) % 7))

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const formatDate = (date: string, style: 'long' | 'short' = 'short') =>
  new Intl.DateTimeFormat(
    undefined,
    style === 'long'
      ? { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }
      : { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
  ).format(utc(date))

export const dayMonth = (date: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(utc(date))

/** An estimate has no weekday. */
export const goalDate = (date: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(utc(date))

export const dayName = (date: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long' }).format(new Date(`${date}T00:00:00Z`))

export function relativeDate(date: string, today: string): string {
  const d = daysBetween(today, date)
  if (d === 0) return 'Today'
  if (d === 1) return 'Tomorrow'
  if (d === -1) return 'Yesterday'
  return formatDate(date)
}

/** How long ago, in one or two words. */
export function ago(time: string) {
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(time)) / 60_000))
  if (min < 1) return 'now'
  if (min < 60) return `${min} min`
  if (min < 1440) return `${Math.floor(min / 60)} h`
  const d = Math.floor(min / 1440)
  return `${d} ${d === 1 ? 'day' : 'days'}`
}
