/** The moment at which a clock in a timezone shows a time of day, today or tomorrow. */
export function nextAt(time: string, zone: string, now = Date.now()): number {
  const show = (ms: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
        .formatToParts(ms)
        .map((x) => [x.type, x.value]),
    )
    return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!)
  }
  const [h, m] = time.split(':').map(Number) as [number, number]
  const wall = new Date(show(now)).setUTCHours(h, m, 0, 0)
  for (const day of [0, 1, 2]) {
    const want = wall + day * 86_400_000
    // Twice, because the clocks may change in between.
    let at = want - (show(now) - Math.floor(now / 1000) * 1000)
    at -= show(at) - want
    if (at > now) return at
  }
  return now + 86_400_000
}
