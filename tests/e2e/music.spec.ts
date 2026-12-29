import { expect, test, type Page } from '@playwright/test'
import { addExercise, logSet, signUp, startEmpty } from './helpers.ts'

/** Stands in for Spotify: its sign-in and its web API. The real one cannot be used in tests. */
async function spotify(page: Page, { awake = true } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const phone = { playing: false, song: 1 }
  let challenge = ''
  const song = (n: number) => ({
    uri: `spotify:track:song${n}`,
    name: `Song ${n}`,
    artists: [{ name: 'The Testers' }],
    duration_ms: 200_000,
    album: { uri: 'spotify:album:one', images: [{ url: 'https://i.scdn.co/image/a' }] },
  })
  const list = { uri: 'spotify:playlist:mine', name: 'My gym list', images: null, owner: { display_name: 'Me' } }
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await page.route('https://i.scdn.co/**', (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path fill="#c63" d="M0 0h9v9H0z"/></svg>',
    }),
  )
  await page.route('https://accounts.spotify.com/authorize?**', (r) => {
    const q = new URL(r.request().url()).searchParams
    expect(q.get('code_challenge_method')).toBe('S256')
    challenge = q.get('code_challenge')!
    return r.fulfill({ status: 302, headers: { location: `${q.get('redirect_uri')}?code=good&state=${q.get('state')}` } })
  })
  await page.route('https://accounts.spotify.com/api/token', async (r) => {
    const q = new URLSearchParams(r.request().postData()!)
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(q.get('code_verifier')!)))
    expect(hash.toString('base64url')).toBe(challenge)
    return r.fulfill({ headers: cors, json: { access_token: 'access', refresh_token: 'refresh', expires_in: 3600 } })
  })
  await page.route('https://api.spotify.com/**', (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    const url = new URL(req.url())
    const path = url.pathname.replace('/v1', '')
    calls.push({ method: req.method(), path: path + url.search, body: req.postDataJSON() as unknown })
    const json = (x: object) => r.fulfill({ headers: cors, json: x })
    if (path === '/me/playlists') return json({ items: [list, null] })
    if (path === '/search')
      return json({ tracks: { items: [song(1), song(2)] }, playlists: { items: [null, list] }, albums: { items: [] } })
    if (path === '/me/player/devices')
      return json({
        devices: awake
          ? [
              { id: 'tv', name: 'TV', type: 'TV' },
              { id: 'phone', name: 'My phone', type: 'Smartphone' },
            ]
          : [],
      })
    if (path === '/me/player' && req.method() === 'GET')
      return phone.playing || calls.some((c) => c.path.includes('device_id=phone'))
        ? json({ is_playing: phone.playing, progress_ms: 1000, device: { id: 'phone', name: 'My phone' }, item: song(phone.song) })
        : r.fulfill({ status: 204, headers: cors })
    if (path === '/me/player/play') phone.playing = true
    if (path === '/me/player/next') phone.song = 2
    if (path === '/me/player/pause') phone.playing = false
    return r.fulfill({ status: 204, headers: cors })
  })
  return calls
}

test('music is chosen, played and paused in the workout, and stops with it', async ({ page }) => {
  const calls = await spotify(page)
  await signUp(page)
  await startEmpty(page)
  const card = page.getByRole('region', { name: 'Music' })
  await card.getByRole('button', { name: 'Connect Spotify' }).click()
  // Back in the same workout.
  await expect(page).toHaveURL(/\/workout\//)
  await card.getByRole('button', { name: 'Choose music' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('My gym list')).toBeVisible()
  await dialog.getByLabel('Search Spotify').fill('test')
  await dialog.getByRole('button', { name: /Song 1/ }).click()
  await expect(dialog).toHaveCount(0)
  await expect
    .poll(() => calls.find((c) => c.path.startsWith('/me/player/play')))
    .toEqual({
      method: 'PUT',
      path: '/me/player/play?device_id=phone',
      body: { context_uri: 'spotify:album:one', offset: { uri: 'spotify:track:song1' } },
    })
  await expect(card.getByText('Song 1', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: 'Pause music' }).click()
  await card.getByRole('button', { name: 'Play music' }).click()
  await card.getByRole('button', { name: 'Next song' }).click()
  await expect(card.getByText('Song 2')).toBeVisible()
  // Pausing the workout pauses the music as well.
  await page.getByRole('button', { name: 'Pause workout' }).click()
  await expect(card.getByRole('button', { name: 'Play music' })).toBeVisible()
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(card.getByRole('button', { name: 'Pause music' })).toBeVisible()
  // The connection and the last choice are still there after a reload.
  await page.reload()
  await expect(card.getByText('Spotify on My phone')).toBeVisible()
  await card.getByRole('button', { name: 'Choose' }).click()
  await expect(dialog.getByRole('region', { name: 'Played before' }).getByText('Song 1')).toBeVisible()
  await dialog.getByRole('button', { name: 'Disconnect Spotify' }).click()
  await expect(card.getByRole('button', { name: 'Connect Spotify', exact: true })).toBeVisible()
})

test('a sleeping Spotify is explained, with a link that opens the wish', async ({ page }) => {
  await spotify(page, { awake: false })
  await signUp(page)
  await startEmpty(page)
  const card = page.getByRole('region', { name: 'Music' })
  await card.getByRole('button', { name: 'Connect Spotify' }).click()
  await card.getByRole('button', { name: 'Choose music' }).click()
  const list = page.getByRole('dialog').getByRole('button', { name: /My gym list/ })
  await list.click()
  await expect(card.getByRole('alert')).toContainText('Spotify is asleep')
  await expect(card.getByRole('link', { name: 'Open Spotify' })).toHaveAttribute('href', 'https://open.spotify.com/playlist/mine')
})

test('a sign-in that was not started here is refused', async ({ page }) => {
  await spotify(page)
  await signUp(page)
  await page.goto('/spotify?code=stolen&state=wrong')
  await expect(page.getByText('Connect Spotify again')).toBeVisible()
})

test('a paused workout stands still, survives a reload and offline use, and goes on with its rest', async ({ page, context }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  const rest = page.getByRole('region', { name: 'Rest timer' })
  await expect(rest).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Pause workout' }).click()
  await expect(page.getByText('Workout paused')).toBeVisible()
  await expect(rest).toHaveCount(0)
  const clock = page.getByRole('timer', { name: 'Elapsed time' })
  const stood = await clock.textContent()
  await page.waitForTimeout(2500)
  await page.reload()
  await expect(clock).toHaveText(stood!)
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Resume workout' }).click()
  await expect(rest).toBeVisible()
  await expect(clock).not.toHaveText(stood!)
  // Logging a set also means that training goes on.
  await page.getByRole('button', { name: 'Pause workout' }).click()
  await logSet(page, 'Bench press', 2, { kg: '80', reps: '5' })
  await expect(page.getByText('Workout paused')).toHaveCount(0)
})
