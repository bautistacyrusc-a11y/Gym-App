/**
 * A page that replaces an old copy of the app on a device. Every version since the first leaves addresses below
 * /api/ to the server, so this page opens even when the saved copy is too old to update itself. It touches only
 * the saved program files. The log on the device stays.
 */
const PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Updating Vigro</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-content: center; gap: 12px; padding: 24px; box-sizing: border-box; background: #050809; color: #f5f7f7; font: 18px/1.5 system-ui, sans-serif; text-align: center }
  h1, p { margin: 0 }
  h1 { font-size: 24px }
  a { color: #4ff2df; padding: 12px }
</style>
<h1>Updating Vigro</h1>
<p role="status">This can take a minute. Keep this page open. Your workouts stay saved.</p>
<noscript><a href="/">Open Vigro</a></noscript>
<script>
  const wait = (ms) => new Promise((f) => setTimeout(f, ms))
  const renew = async (r) => {
    await r.update()
    const next = r.installing || r.waiting
    if (!next) return true
    while (next.state !== 'activated' && next.state !== 'redundant') await wait(200)
    return next.state === 'activated'
  }
  const run = async () => {
    for (const r of (await navigator.serviceWorker?.getRegistrations()) ?? []) {
      const ok = await Promise.race([renew(r).catch(() => false), wait(60000)])
      // Without the old program the next page comes straight from the server.
      if (!ok && navigator.onLine) await r.unregister()
    }
  }
  run().catch(() => undefined).then(() => location.replace('/'))
</script>
</html>`

export const updatePage = () =>
  new Response(PAGE, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
