import { expect, test } from '@playwright/test'
import { addExercise, logSet, signUp, startEmpty } from './helpers.ts'

const LIST = 'https://open.spotify.com/playlist/37i9dQZF1DX76Wlfdnj7AP'
test('music from Spotify is kept for every workout, and other links are refused', async ({ page }) => {
  await page.route('https://open.spotify.com/**', (r) => r.fulfill({ contentType: 'text/html', body: 'player' }))
  await signUp(page)
  await startEmpty(page)
  await page.getByRole('button', { name: 'Add music from Spotify' }).click()
  await page.getByLabel('Spotify link').fill('https://example.com/song')
  await page.getByRole('button', { name: 'Save music' }).click()
  await expect(page.getByRole('alert')).toContainText('not a Spotify link')
  await page.getByLabel('Spotify link').fill(`${LIST}?si=abc`)
  await page.getByRole('button', { name: 'Save music' }).click()
  await expect(page.getByRole('link', { name: 'Open Spotify' })).toHaveAttribute('href', LIST)
  // Nothing is loaded from Spotify before it is asked for.
  await expect(page.getByTitle('Spotify player')).toHaveCount(0)
  await page.getByRole('button', { name: 'Play here' }).click()
  await expect(page.frameLocator('[title="Spotify player"]').getByText('player')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Open Spotify' })).toBeVisible()
})

test('taps are felt, and not when that is turned off', async ({ page }) => {
  await page.addInitScript(() => {
    const felt: unknown[] = []
    Object.assign(window, { felt })
    navigator.vibrate = (p) => (felt.push(p), true)
  })
  const count = () => page.evaluate(() => (window as unknown as { felt: unknown[] }).felt.length)
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  const before = await count()
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  expect(await count()).toBeGreaterThan(before)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('checkbox', { name: 'Feel taps' }).click()
  await expect(page.getByRole('checkbox', { name: 'Feel taps' })).not.toBeChecked()
  const after = await count()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible()
  expect(await count()).toBe(after)
})

test('tapping a message leads to its page, and never to another site', async ({ page }) => {
  await signUp(page)
  const tell = (go: string) =>
    page.evaluate((to) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { go: to } })), go)
  await tell('//example.com')
  await tell('/food')
  await expect(page).toHaveURL('/food')
})

test('the server takes over the rest timer while the phone is locked', async ({ page }) => {
  await page.addInitScript(() => {
    // The browser used for tests refuses every notification.
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    // The test browser has no message service, so a device is made up. The server itself is tested with a real one.
    const sub = {
      options: {},
      toJSON: () => ({ endpoint: 'https://web.push.apple.com/test', keys: { p256dh: 'x', auth: 'y' } }),
    }
    PushManager.prototype.getSubscription = () => Promise.resolve(null)
    PushManager.prototype.subscribe = () => Promise.resolve(sub as unknown as PushSubscription)
  })
  await page.route('**/api/push/device', (r) => r.fulfill({ json: {} }))
  const sent: { at: number | null; url: string }[] = []
  await page.route('**/api/push/rest', (r) => {
    sent.push(r.request().postDataJSON() as (typeof sent)[0])
    return r.fulfill({ json: {} })
  })
  await signUp(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.getByRole('link', { name: 'Settings' }).click()
  const known = page.waitForResponse('**/api/push/device')
  await page.getByRole('checkbox', { name: /Notify when/ }).click()
  await known
  await page.getByRole('button', { name: 'Back' }).click()
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await expect(page.getByRole('region', { name: 'Rest timer' })).toBeVisible()
  const look = (state: string) =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: s })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await look('hidden')
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]!.at).toBeGreaterThan(Date.now())
  expect(sent[0]!.url).toMatch(/^\/workout\//)
  await look('visible')
  await expect.poll(() => sent.at(-1)?.at).toBeNull()
})
