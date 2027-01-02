import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import {
  addExercise,
  done,
  finish,
  goTab,
  logSet,
  setField,
  signIn,
  signUp,
  startEmpty,
  synced,
  google,
  leaveSettings,
  openSetting,
} from './helpers.ts'

const openProgress = async (page: import('@playwright/test').Page, tab: string) => {
  await goTab(page, 'Progress')
  await page.getByRole('navigation', { name: 'Progress sections' }).getByRole('link', { name: tab }).click()
}
const setUnit = async (page: import('@playwright/test').Page, unit: 'lb' | 'kg') => {
  await openSetting(page, 'Units and dates')
  await page.getByRole('combobox', { name: 'Weight' }).selectOption(unit)
  await leaveSettings(page)
}

test('an 80 kg × 5 set survives an offline reload, syncs once, and keeps its value through pounds', async ({ page, context, browser }) => {
  const user = await signUp(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await synced(page)

  // Answered requests only: an attempt while offline never reaches the server.
  const writes: string[] = []
  page.on('response', (r) => {
    if (r.url().endsWith('/api/sync/push/sets')) writes.push(r.request().postData() ?? '')
  })
  await context.setOffline(true)
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await page.reload()
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/saved on this device/).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Rest timer' })).toBeVisible()
  await finish(page)
  await expect(page.getByText('80 kg × 5').first()).toBeVisible()

  await context.setOffline(false)
  await synced(page)
  expect(writes.filter((body) => body.includes('"status":"done"'))).toHaveLength(1)
  await setUnit(page, 'lb')
  await openProgress(page, 'Best')
  await expect(page.getByText('176.4 lb × 5').first()).toBeVisible()
  await setUnit(page, 'kg')
  await expect(page.getByText('80 kg × 5').first()).toBeVisible()
  await synced(page)

  // A second device sees one session with one set.
  const other = await (await browser.newContext()).newPage()
  await signIn(other, user)
  await goTab(other, 'Progress')
  await expect(other.getByText(/^1 set\./)).toHaveCount(1)
  await other.getByRole('link', { name: /^Open session/ }).click()
  await expect(other.getByText('80 kg × 5').first()).toBeVisible()
})

test('warm-ups stay out of working sets, misses out of best lifts, and per-hand carries apart from yoke loads', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await page.getByRole('button', { name: 'Bench press, set 1, working. Set details' }).click()
  await page.getByLabel('Kind of set').selectOption('warmup')
  await page.getByRole('button', { name: 'Close' }).first().click()
  await logSet(page, 'Bench press', 1, { kg: '150', reps: '5' })
  await logSet(page, 'Bench press', 2, { kg: '80', reps: '5' })
  await addExercise(page, "Farmer's walk")
  await logSet(page, "Farmer's walk", 1, { 'kg per hand': '40', metres: '20', time: '18' })
  await addExercise(page, 'Yoke walk')
  await logSet(page, 'Yoke walk', 1, { kg: '180', metres: '20', time: '16' })
  await addExercise(page, 'Snatch')
  await setField(page, 'Snatch', 1, 'kg').fill('70')
  await setField(page, 'Snatch', 1, 'reps').fill('1')
  await page.getByRole('button', { name: /^Snatch, set 1.*made$/ }).click()
  // Set 2 takes over set 1 as a suggestion a moment later.
  await expect(setField(page, 'Snatch', 2, 'reps')).toHaveValue('1')
  await setField(page, 'Snatch', 2, 'kg').fill('75')
  await page.getByRole('button', { name: /^Snatch, set 2.*missed$/ }).click()
  await finish(page)
  // Bench 1, carry 1, yoke 1 and two attempts.
  await expect(page.locator('.facts div', { hasText: 'Sets' }).locator('dd')).toHaveText('5')
  await openProgress(page, 'Best')
  const section = (name: string) => page.locator('section', { has: page.getByRole('heading', { name, exact: true }) })
  await expect(section('Bench press')).toContainText('80 kg × 5')
  await expect(section('Bench press')).not.toContainText('150')
  await expect(section("Farmer's walk")).toContainText('40 kg per hand · 20 m · 18 s')
  await expect(section("Farmer's walk")).not.toContainText('180')
  await expect(section('Yoke walk')).toContainText('180 kg · 20 m · 16 s')
  await expect(section('Yoke walk')).not.toContainText('per hand')
  await expect(section('Snatch')).toContainText('70 kg')
  await expect(section('Snatch')).not.toContainText('75')
})

test('editing and deleting a session updates the goal and the records', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await finish(page)
  await openProgress(page, 'Goals')
  await page.getByRole('button', { name: 'Add goal' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Exercise').selectOption({ label: 'Bench press' })
  await form.getByLabel('Target, kg').fill('100')
  await form.getByLabel('For at least this many reps').fill('5')
  await form.getByLabel('Starting point, kg').fill('60')
  await form.getByRole('button', { name: 'Save goal' }).click()
  const bar = page.getByRole('progressbar')
  await expect(bar).toHaveAttribute('aria-valuenow', '50')

  await openProgress(page, 'Workouts')
  await page.getByRole('link', { name: /^Open session/ }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: /^Bench press, set 1.*details$/ }).waitFor()
  const load = setField(page, 'Bench press', 1, 'kg')
  if (!(await load.isVisible())) await done(page, 'Bench press', 1).click()
  await load.fill('90')
  await load.blur()
  if ((await done(page, 'Bench press', 1).getAttribute('aria-pressed')) === 'false') {
    await page.waitForTimeout(700)
    await done(page, 'Bench press', 1).click()
  }
  await page.getByRole('button', { name: 'Done editing' }).click()
  await expect(page.getByText('90 kg × 5').first()).toBeVisible()
  await openProgress(page, 'Goals')
  await expect(bar).toHaveAttribute('aria-valuenow', '75')
  await openProgress(page, 'Best')
  await expect(page.getByText('90 kg × 5').first()).toBeVisible()

  await openProgress(page, 'Workouts')
  await page.getByRole('link', { name: /^Open session/ }).click()
  await page.getByRole('button', { name: 'Delete session' }).click()
  await openProgress(page, 'Best')
  await expect(page.getByText('Your best lifts show up here after your first workout.')).toBeVisible()
  await openProgress(page, 'Goals')
  await expect(page.getByText('None yet')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(bar).toHaveAttribute('aria-valuenow', '75')
})

test('changing a routine leaves the old session as it was', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await finish(page)
  await page.getByRole('button', { name: 'Save as my workout' }).click()
  await expect(page).toHaveURL(/\/train\/routines\//)
  await page.getByRole('button', { name: 'Start workout' }).click()
  await logSet(page, 'Bench press', 1, { kg: '82.5', reps: '5' })
  await finish(page)
  await page.goto('/train/routines')
  await page.getByRole('link', { name: /^Open session/ }).click()
  await page.getByLabel('Name').fill('Renamed day')
  await page.getByLabel('Name').blur()
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await page.getByRole('dialog').getByRole('searchbox').fill('Plank')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Plank/ })
    .first()
    .click()
  await expect(page.getByRole('main').getByText('Plank').first()).toBeVisible()
  await openProgress(page, 'Workouts')
  await expect(page.getByRole('link', { name: /^Open session/ })).toHaveCount(2)
  await expect(page.getByText('Plank')).toHaveCount(0)
})

test('two quick taps on Done log one set, and the timer survives a reload', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await setField(page, 'Bench press', 1, 'kg').fill('80')
  await setField(page, 'Bench press', 1, 'reps').fill('5')
  await done(page, 'Bench press', 1).dblclick()
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true')
  await expect(done(page, 'Bench press', 2)).toHaveAttribute('aria-pressed', 'false')
  const timer = page.getByRole('region', { name: 'Rest timer' })
  await timer.getByRole('button', { name: 'Add 15 seconds' }).click()
  const seconds = async () => {
    const [m, s] = (await timer.textContent())!
      .match(/(\d+):(\d\d)/)!
      .slice(1)
      .map(Number)
    return m! * 60 + s!
  }
  await expect.poll(seconds).toBeGreaterThan(120)
  const before = await seconds()
  await page.waitForTimeout(2000)
  await page.reload()
  const after = await seconds()
  expect(before - after).toBeGreaterThanOrEqual(2)
  expect(before - after).toBeLessThan(10)
  await timer.getByRole('button', { name: 'Skip' }).click()
  await expect(timer).toHaveCount(0)
})

test('settings, export, and confirmed account deletion', async ({ page }) => {
  const user = await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await finish(page)
  await openSetting(page, 'Theme and text')
  await page.getByLabel('Theme').selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.goto('/settings/data')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
  expect(readFileSync(await file.path(), 'utf8')).toMatch(/Bench press.*,80,kg,total,80,5,/)

  await page.getByRole('button', { name: 'Delete account' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Delete everything' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Type delete to confirm.')
  // An older sign-in has to be confirmed first. The server decides that; here its answer is played back.
  await page.route('**/api/account', (r) => r.fulfill({ status: 403, json: { error: 'confirm' } }), { times: 1 })
  await dialog.getByLabel('Type delete to confirm').fill('delete')
  await dialog.getByRole('button', { name: 'Delete everything' }).click()
  await dialog.getByRole('link', { name: 'Confirm with Google' }).click()
  await google(page, user)
  await dialog.getByLabel('Type delete to confirm').fill('delete')
  await dialog.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible()
  await expect.poll(async () => (await page.evaluate(() => indexedDB.databases())).filter((d) => d.name?.startsWith('gymlog-'))).toEqual([])
  // Signing in again starts an empty log.
  await signUp(page, user)
  await goTab(page, 'Progress')
  await expect(page.getByText('Your finished workouts show up here')).toBeVisible()
})

test("a second account on the same device never sees the first one's log", async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await finish(page)
  await synced(page)
  await openSetting(page, 'Profile and sign-in')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible()
  await signUp(page)
  await goTab(page, 'Progress')
  await expect(page.getByText('Your finished workouts show up here')).toBeVisible()
})

test('the log button and the row check do the same, and a double tap logs one set', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await setField(page, 'Bench press', 1, 'kg').fill('80')
  await setField(page, 'Bench press', 1, 'reps').fill('5')
  await page.getByRole('button', { name: 'Log set 1' }).dblclick()
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true')
  await expect(done(page, 'Bench press', 2)).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('region', { name: 'Rest timer' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Log set 2' })).toBeInViewport()
  await addExercise(page, 'Clean and jerk')
  await expect(page.getByRole('button', { name: /^Log set/ })).toHaveCount(1)
})

test('a missed attempt can be logged from the large buttons', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Clean and jerk')
  await page.getByRole('textbox', { name: /^Clean and jerk, set 1, .*kg/ }).fill('90')
  await setField(page, 'Clean and jerk', 1, 'reps').fill('1')
  await page.getByRole('button', { name: 'Missed', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Clean and jerk, set 1, .*, missed$/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Made set 2' })).toBeVisible()
})
